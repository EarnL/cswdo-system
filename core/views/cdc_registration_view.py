import json
import mimetypes
from pathlib import Path

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.http import FileResponse, Http404, HttpResponse
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.models import (
    CDC,
    CDCAuditLog,
    CDCRegistrationRequest,
    ESSENTIAL_ELEMENTS_TEMPLATE,
    PRIVATE_PERMIT_ELEMENTS_TEMPLATE,
)
from core.serializers.cdc_registration_serializer import CDCRegistrationRequestSerializer
from core.services.activity_log_service import ActivityLogService
from core.services.data_integration_service import DataIntegrationService
from core.services.notification_service import NotificationService
from core.services.report_file_service import ReportFileService


User = get_user_model()


def build_registration_number(cdc, issued_on):
    return f'REG-LCN-{issued_on:%Y}-{cdc.id:04d}'


def create_cdw_user_from_payload(payload, created_by):
    """
    Atomically create a CDW account (role strictly locked to 'cdw') during CDC registration/approval.
    """
    if not isinstance(payload, dict):
        raise ValidationError({'create_cdw_account': 'Provide valid CDW account details.'})
    username = str(payload.get('username') or '').strip()
    password = str(payload.get('password') or '')
    email = str(payload.get('email') or '').strip()
    first_name = str(payload.get('first_name') or '').strip()
    last_name = str(payload.get('last_name') or '').strip()

    if not username:
        raise ValidationError({'cdw_username': 'Username is required to create the CDW account.'})
    if User.objects.filter(username__iexact=username).exists():
        raise ValidationError({'cdw_username': f'Username "{username}" is already taken. Choose another username.'})
    if len(password) < 8:
        raise ValidationError({'cdw_password': 'Temporary password must be at least 8 characters.'})

    user = User(
        username=username,
        email=email,
        first_name=first_name,
        last_name=last_name,
        role='cdw',
        office_source=None,
        department='Assigned CDC',
        position='Child Development Worker',
        created_by=created_by,
        is_active=True,
    )
    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise ValidationError({'cdw_password': ' '.join(exc.messages)})
    user.set_password(password)
    user.save()
    ActivityLogService.log(
        created_by,
        'account_created',
        f'Created CDW account {user.username} during CDC registration',
        target_type='user',
        target_id=user.id,
        metadata={'role': 'cdw'},
    )
    return user


class CDCRegistrationRequestViewSet(viewsets.ModelViewSet):
    """
    ECCD Guidelines Section 1.3 & Appendix A/B/C:
    - Barangay Officials submit Public CDC registrations (lessening Admin encoding workload).
    - CSWDO Staff verifies Appendix A/B + uploaded proofs and forwards to Admin.
    - CSWDO Admin approves registration, auto-creating the official CDC and optionally assigning a CDW.
    """

    serializer_class = CDCRegistrationRequestSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    def get_queryset(self):
        queryset = CDCRegistrationRequest.objects.select_related(
            'submitted_by',
            'barangay',
            'staff_reviewer',
            'admin_approver',
            'approved_cdc',
        )
        user = self.request.user
        if user.role == 'barangay':
            if user.barangay_id:
                return queryset.filter(barangay_id=user.barangay_id)
            return queryset.filter(submitted_by=user)
        if user.role in ['staff', 'admin']:
            return queryset
        return queryset.none()

    def _parse_json_fields(self, raw_data):
        # Convert QueryDict to a plain Python dict so parsed list/dict JSON values are preserved
        if hasattr(raw_data, 'keys'):
            data = {key: raw_data.get(key) for key in raw_data.keys()}
        else:
            data = dict(raw_data)
        for field in ('programs_offered', 'essential_elements'):
            val = data.get(field)
            if isinstance(val, str):
                try:
                    data[field] = json.loads(val)
                except (ValueError, TypeError):
                    pass
        return data

    @action(detail=False, methods=['get'], url_path='templates')
    def templates(self, request):
        return Response({
            'public_essential_elements': ESSENTIAL_ELEMENTS_TEMPLATE,
            'private_permit_elements': PRIVATE_PERMIT_ELEMENTS_TEMPLATE,
            'programs_options': [
                {'key': 'infants', 'label': 'Infants (0–11 months)'},
                {'key': 'toddlers', 'label': 'Toddlers (1–2 years old)'},
                {'key': 'prek1', 'label': 'Pre-K1 (3–3.11 years old)'},
                {'key': 'prek2', 'label': 'Pre-K2 (4–4.11 years old)'},
            ],
        })

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        if request.user.role not in ['barangay', 'staff', 'admin']:
            return Response(
                {'error': 'Only Barangay Officials or CSWDO personnel can submit a CDC registration.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        data = self._parse_json_fields(request.data)
        if request.user.role == 'barangay':
            if not request.user.barangay_id:
                return Response(
                    {'error': 'Your Barangay account is not yet linked to a Barangay. Contact CSWDO Admin.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            data['barangay'] = request.user.barangay_id

        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        instance = serializer.save(
            submitted_by=request.user,
            status='pending_review',
        )

        ActivityLogService.log(
            request.user,
            'cdc_registration_submitted',
            f'CDC registration submitted for {instance.cdc_name} ({instance.barangay.name})',
            target_type='cdc_registration',
            target_id=instance.id,
        )
        NotificationService.notify_cdc_registration_submitted(instance)
        return Response(self.get_serializer(instance).data, status=status.HTTP_201_CREATED)

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        instance = self.get_object()
        if request.user.role == 'barangay':
            if instance.status not in ['pending_review', 'needs_revision']:
                return Response(
                    {'error': 'Only pending or returned registrations can be edited.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        elif request.user.role not in ['staff', 'admin']:
            return Response({'error': 'Not authorized to edit this registration.'}, status=status.HTTP_403_FORBIDDEN)

        data = self._parse_json_fields(request.data)
        if request.user.role == 'barangay' and request.user.barangay_id:
            data['barangay'] = request.user.barangay_id
        serializer = self.get_serializer(instance, data=data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='resubmit')
    @transaction.atomic
    def resubmit(self, request, pk=None):
        instance = self.get_object()
        if request.user.role != 'barangay':
            return Response({'error': 'Only the submitting Barangay can resubmit this registration.'}, status=status.HTTP_403_FORBIDDEN)
        if instance.status != 'needs_revision':
            raise ValidationError({'error': 'Only registrations returned for revision can be resubmitted.'})

        remarks = str(request.data.get('barangay_remarks') or '').strip()
        if remarks:
            instance.barangay_remarks = remarks
        instance.status = 'pending_review'
        instance.save(update_fields=['status', 'barangay_remarks', 'updated_at'])

        ActivityLogService.log(
            request.user,
            'cdc_registration_resubmitted',
            f'CDC registration resubmitted for {instance.cdc_name}',
            target_type='cdc_registration',
            target_id=instance.id,
        )
        NotificationService.notify_cdc_registration_submitted(instance)
        return Response(self.get_serializer(instance).data)

    @action(detail=True, methods=['post'], url_path='staff-verify')
    @transaction.atomic
    def staff_verify(self, request, pk=None):
        instance = self.get_object()
        if request.user.role != 'staff':
            return Response({'error': 'Only CSWDO Staff can verify CDC registrations.'}, status=status.HTTP_403_FORBIDDEN)
        if instance.status not in ['pending_review', 'needs_revision']:
            raise ValidationError({'error': 'This registration is not awaiting staff verification.'})

        instance.status = 'verified_by_staff'
        instance.staff_reviewer = request.user
        instance.staff_remarks = str(request.data.get('remarks') or '').strip()
        instance.staff_reviewed_at = timezone.now()
        instance.save(update_fields=['status', 'staff_reviewer', 'staff_remarks', 'staff_reviewed_at', 'updated_at'])

        ActivityLogService.log(
            request.user,
            'cdc_registration_verified',
            f'CDC registration verified by staff for {instance.cdc_name}',
            target_type='cdc_registration',
            target_id=instance.id,
        )
        NotificationService.notify_cdc_registration_verified(instance)
        return Response(self.get_serializer(instance).data)

    @action(detail=True, methods=['post'], url_path='needs-revision')
    @transaction.atomic
    def needs_revision(self, request, pk=None):
        instance = self.get_object()
        if request.user.role not in ['staff', 'admin']:
            return Response({'error': 'Only CSWDO Staff or Admin can return a registration for revision.'}, status=status.HTTP_403_FORBIDDEN)
        if instance.status not in ['pending_review', 'verified_by_staff']:
            raise ValidationError({'error': 'This registration can no longer be returned for revision.'})

        remarks = str(request.data.get('remarks') or '').strip()
        if not remarks:
            raise ValidationError({'remarks': 'Explain clearly what the Barangay needs to correct or upload.'})

        instance.status = 'needs_revision'
        if request.user.role == 'staff':
            instance.staff_reviewer = request.user
            instance.staff_remarks = remarks
            instance.staff_reviewed_at = timezone.now()
            instance.save(update_fields=['status', 'staff_reviewer', 'staff_remarks', 'staff_reviewed_at', 'updated_at'])
        else:
            instance.admin_approver = request.user
            instance.admin_remarks = remarks
            instance.save(update_fields=['status', 'admin_approver', 'admin_remarks', 'updated_at'])

        ActivityLogService.log(
            request.user,
            'cdc_registration_needs_revision',
            f'CDC registration returned to barangay for {instance.cdc_name}',
            target_type='cdc_registration',
            target_id=instance.id,
        )
        NotificationService.notify_cdc_registration_returned(instance)
        return Response(self.get_serializer(instance).data)

    @action(detail=True, methods=['post'], url_path='admin-decision')
    @transaction.atomic
    def admin_decision(self, request, pk=None):
        instance = self.get_object()
        if request.user.role != 'admin':
            return Response({'error': 'Only CSWDO Admin can approve or reject CDC registrations.'}, status=status.HTTP_403_FORBIDDEN)

        decision = request.data.get('decision')
        remarks = str(request.data.get('remarks') or '').strip()
        assigned_cdw_id = request.data.get('assigned_cdw')
        create_cdw_payload = request.data.get('create_cdw_account')

        if decision not in ['approved', 'rejected']:
            raise ValidationError({'decision': 'Decision must be approved or rejected.'})
        if instance.status in ['approved', 'rejected']:
            if instance.status == decision:
                return Response(self.get_serializer(instance).data)
            return Response({'error': 'A final decision has already been recorded.'}, status=status.HTTP_409_CONFLICT)
        if instance.status not in ['verified_by_staff', 'pending_review']:
            raise ValidationError({'error': 'Registration must be verified before final approval.'})

        assigned_cdw = None
        created_cdw_summary = None
        if decision == 'approved':
            if create_cdw_payload:
                assigned_cdw = create_cdw_user_from_payload(create_cdw_payload, request.user)
                created_cdw_summary = {
                    'id': assigned_cdw.id,
                    'username': assigned_cdw.username,
                    'email': assigned_cdw.email,
                    'full_name': f'{assigned_cdw.first_name} {assigned_cdw.last_name}'.strip() or assigned_cdw.username,
                    'role': 'cdw',
                }
            elif assigned_cdw_id not in (None, ''):
                assigned_cdw = User.objects.filter(pk=assigned_cdw_id, role='cdw', is_active=True).first()
                if not assigned_cdw:
                    raise ValidationError({'assigned_cdw': 'Select an active CDW user account.'})
                if CDC.objects.filter(assigned_cdw=assigned_cdw).exists():
                    raise ValidationError({'assigned_cdw': 'This CDW is already assigned to another CDC.'})

        instance.status = decision
        instance.admin_approver = request.user
        instance.admin_remarks = remarks
        instance.final_decision_at = timezone.now()

        if decision == 'approved':
            today = timezone.localdate()
            programs = instance.programs_offered or []
            cdc = CDC.objects.create(
                name=instance.cdc_name,
                barangay=instance.barangay,
                cdc_type=instance.cdc_type,
                registration_status='registered',
                registered_by=instance.submitted_by,
                address=instance.address,
                contact_person=instance.contact_person or instance.barangay_captain_name,
                contact_number=instance.contact_number,
                email=instance.email,
                operating_days=instance.operating_days,
                operating_hours=instance.operating_hours,
                has_water_supply=instance.has_water_supply,
                has_sanitation=instance.has_sanitation,
                has_electricity=instance.has_electricity,
                building_type=instance.building_type or 'barangay',
                total_area=instance.total_area,
                offers_infant_care='infants' in programs,
                offers_toddler_care='toddlers' in programs,
                offers_preschool=('prek1' in programs or 'prek2' in programs),
                establishment_date=instance.establishment_date,
                assigned_cdw=assigned_cdw,
                latitude=instance.latitude,
                longitude=instance.longitude,
                max_capacity=instance.max_capacity or 30,
                capacity_per_session=instance.capacity_per_session or 30,
                sessions_per_day=instance.sessions_per_day or 1,
                current_enrollment=0,
                accreditation_status='pending',
                is_accredited=False,
            )
            cdc.registration_number = build_registration_number(cdc, today)
            cdc.save(update_fields=['registration_number', 'updated_at'])
            instance.approved_cdc = cdc

            CDCAuditLog.objects.create(
                cdc=cdc,
                actor=request.user,
                action='created',
                summary=f'Registered via Barangay submission REG-REQ-{instance.id:04d} ({instance.barangay.name}).',
                field_changes={
                    'registration_number': {'from': None, 'to': cdc.registration_number},
                    'registered_by': {'from': None, 'to': instance.submitted_by.username},
                },
            )
            try:
                DataIntegrationService._calculate_gap_analysis(cdc.barangay)
                DataIntegrationService._generate_snp_recommendation(cdc.barangay)
            except Exception:
                pass

        instance.save()
        ActivityLogService.log(
            request.user,
            f'cdc_registration_{decision}',
            f'CDC registration {decision} for {instance.cdc_name}',
            target_type='cdc_registration',
            target_id=instance.id,
        )
        NotificationService.notify_cdc_registration_decided(instance)
        response_data = dict(self.get_serializer(instance).data)
        if created_cdw_summary:
            response_data['created_cdw_account'] = created_cdw_summary
        return Response(response_data)

    @action(detail=True, methods=['get'], url_path=r'file/(?P<slot>endorsement|facility_photo|additional)')
    def serve_file(self, request, pk=None, slot=None):
        instance = self.get_object()
        field_map = {
            'endorsement': instance.endorsement_file,
            'facility_photo': instance.facility_photo,
            'additional': instance.additional_document,
        }
        file_field = field_map.get(slot)
        if not file_field:
            raise Http404('No file uploaded for this slot.')

        filename = Path(file_field.name).name
        inline = request.query_params.get('inline') in ('1', 'true', 'yes')
        content_type, _ = mimetypes.guess_type(filename)
        content_type = content_type or 'application/octet-stream'

        try:
            response = FileResponse(
                file_field.open('rb'),
                as_attachment=not inline,
                filename=filename,
                content_type=content_type,
            )
        except (FileNotFoundError, OSError):
            if Path(filename).suffix.lower() == '.pdf':
                lines = [
                    'CITY GOVERNMENT OF LUCENA — CSWDO',
                    'ECCD CDC Registration Supporting Document Summary',
                    '',
                    f'Center: {instance.cdc_name}',
                    f'Barangay: {instance.barangay.name}',
                    f'Barangay Captain: {instance.barangay_captain_name or "Not specified"}',
                    f'Document Slot: {slot.replace("_", " ").title()}',
                ]
                pdf_bytes = ReportFileService._build_pdf_from_pages([lines])
                response = HttpResponse(pdf_bytes, content_type='application/pdf')
                disposition = 'inline' if inline else 'attachment'
                response['Content-Disposition'] = f'{disposition}; filename="{filename}"'
            else:
                raise Http404('File is unavailable on server storage.')

        response['Cache-Control'] = 'no-store'
        return response
