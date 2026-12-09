import mimetypes
from pathlib import Path

from django.db import transaction
from django.http import FileResponse, Http404, HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import CDC, PreOpeningRequirement
from core.services.preopening_service import SECTIONS, live_evidence_summary, preparation_summary


class PreparationInput(serializers.Serializer):
    data = serializers.JSONField()
    evidence = serializers.FileField(required=False)

    def validate_evidence(self, value):
        if value.size > 10 * 1024 * 1024:
            raise serializers.ValidationError('Choose a file smaller than 10 MB.')
        if Path(value.name).suffix.lower() not in ['.pdf', '.jpg', '.jpeg', '.png']:
            raise serializers.ValidationError('Choose a PDF, JPG or PNG file.')
        return value


class PreOpeningView(APIView):
    permission_classes = [IsAuthenticated]

    def center(self, request, cdc_id):
        centers = CDC.objects.select_related('barangay')
        if request.user.role == 'cdw':
            centers = centers.filter(assigned_cdw=request.user)
        elif request.user.role == 'barangay':
            if request.user.barangay_id:
                centers = centers.filter(barangay_id=request.user.barangay_id)
            else:
                centers = centers.none()
        elif request.user.role not in ['admin', 'staff']:
            raise PermissionDenied('Only assigned CDWs, Barangay officials, and CSWDO reviewers can access requirements.')
        return get_object_or_404(centers, pk=cdc_id)

    def _default_basic_data(self, center):
        programs = []
        if center.offers_infant_care:
            programs.append('Infants (0–11 months)')
        if center.offers_toddler_care:
            programs.append('Toddlers (1–2 years old)')
        if center.offers_preschool:
            programs.extend(['Pre-K1 (3–3.11 years old)', 'Pre-K2 (4–4.11 years old)'])
        if not programs:
            programs = ['Pre-K1 (3–3.11 years old)', 'Pre-K2 (4–4.11 years old)']
        return {
            'letter_date': '',
            'target_cycle': 'Initial Recognition Application',
            'programs_offered': programs,
            'operating_days': center.operating_days or 'Monday – Friday',
            'operating_hours': center.operating_hours or '8:00 AM – 12:00 PM',
            'capacity': str(center.max_capacity or 30),
        }

    def get(self, request, cdc_id, section=None):
        center = self.center(request, cdc_id)
        if section:
            record = get_object_or_404(PreOpeningRequirement, cdc=center, section=section)
            if not record.evidence:
                raise ValidationError('No supporting file has been uploaded.')
            filename = Path(record.evidence.name).name
            inline = request.query_params.get('inline') in ('1', 'true', 'yes')
            content_type, _ = mimetypes.guess_type(filename)
            content_type = content_type or 'application/octet-stream'
            try:
                response = FileResponse(
                    record.evidence.open('rb'),
                    as_attachment=not inline,
                    filename=filename,
                    content_type=content_type,
                )
            except (FileNotFoundError, OSError):
                if Path(filename).suffix.lower() == '.pdf':
                    from core.services.report_file_service import ReportFileService
                    lines = [
                        'CITY GOVERNMENT OF LUCENA — CSWDO',
                        'ECCD Recognition Documentary Requirement Summary',
                        '',
                        f'Center: {center.name}',
                        f'Barangay: {center.barangay.name}',
                        f'Section: {section.title()}',
                        '',
                    ]
                    for k, v in (record.data or {}).items():
                        if isinstance(v, list):
                            lines.append(f'{k.replace("_", " ").title()}: {", ".join(str(x) for x in v)}')
                        elif v not in (None, ''):
                            lines.append(f'{k.replace("_", " ").title()}: {v}')
                    pdf_bytes = ReportFileService._build_pdf_from_pages([lines])
                    response = HttpResponse(pdf_bytes, content_type='application/pdf')
                    disposition = 'inline' if inline else 'attachment'
                    response['Content-Disposition'] = f'{disposition}; filename="{filename}"'
                else:
                    raise Http404('Supporting file is unavailable on server storage. Please re-upload it.')
            response['Cache-Control'] = 'no-store'
            return response

        records = {record.section: record for record in center.preopening_requirements.all()}
        sections = []
        for definition in SECTIONS:
            record = records.get(definition['key'])
            data = record.data if (record and isinstance(record.data, dict)) else {}
            if not record and definition['key'] == 'basic':
                data = self._default_basic_data(center)
            filename = Path(record.evidence.name).name if (record and record.evidence) else ''
            sections.append({
                **definition,
                'data': data,
                'filename': filename,
                'has_file': bool(filename),
                'file_url': f'/api/cdcs/{center.pk}/pre-opening/{definition["key"]}/' if filename else '',
                'updated_at': record.updated_at if record else None,
            })

        return Response({
            'cdc': {
                'id': center.pk,
                'name': center.name,
                'barangay': center.barangay.name,
                'address': center.address,
                'cdc_type': center.cdc_type,
                'registration_status': center.registration_status,
                'registration_number': center.registration_number,
                'accreditation_status': center.accreditation_status,
                'recognition_level': center.recognition_level,
            },
            'live_evidence': live_evidence_summary(center),
            'sections': sections,
            **preparation_summary(center),
        })

    @transaction.atomic
    def put(self, request, cdc_id, section):
        center = self.center(request, cdc_id)
        if request.user.role != 'cdw':
            raise PermissionDenied('Only the assigned CDW can edit accreditation requirements.')
        definition = next((item for item in SECTIONS if item['key'] == section), None)
        if not definition:
            raise ValidationError('Choose a valid requirement section.')

        inputs = PreparationInput(data=request.data)
        inputs.is_valid(raise_exception=True)
        data = inputs.validated_data['data']
        field_map = {field['key']: field for field in definition['fields']}
        if not isinstance(data, dict) or set(data) - set(field_map):
            raise ValidationError({'data': 'Only fields from this requirement section are allowed.'})

        cleaned = {}
        for key, value in data.items():
            field = field_map[key]
            kind = field['kind']
            if kind == 'checkbox_group':
                if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
                    raise ValidationError({key: 'Select valid checklist options.'})
                allowed_options = set(field.get('options') or [])
                invalid = [item for item in value if allowed_options and item not in allowed_options]
                if invalid:
                    raise ValidationError({key: 'Invalid option selected.'})
                cleaned[key] = list(dict.fromkeys(value))
            elif kind == 'number':
                raw_str = str(value if value is not None else '').strip()
                if raw_str:
                    if len(raw_str) > 6 or not raw_str.isdecimal():
                        raise ValidationError({key: 'Enter a valid whole number.'})
                    num = int(raw_str)
                    min_v = field.get('min', 0)
                    max_v = field.get('max', 10000)
                    if not min_v <= num <= max_v:
                        raise ValidationError({key: f'Enter a number between {min_v} and {max_v}.'})
                cleaned[key] = raw_str
            else:
                if not isinstance(value, str) or len(value) > 5000:
                    raise ValidationError({key: 'Use text of at most 5,000 characters.'})
                cleaned[key] = value.strip()

        CDC.objects.select_for_update().get(pk=center.pk)
        record, _ = PreOpeningRequirement.objects.get_or_create(cdc=center, section=section)
        record.data = cleaned
        if 'evidence' in inputs.validated_data:
            record.evidence = inputs.validated_data['evidence']
        record.save()
        return Response(preparation_summary(center))
