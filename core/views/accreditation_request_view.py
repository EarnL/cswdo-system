from django.core.files.base import ContentFile
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError

from core.accreditation_checklist import get_accreditation_checklist, PASSING_PERCENTAGE
from core.models import AccreditationRequest, AuthorityDocument, CDC, PermitRecord
from core.serializers.accreditation_serializer import AccreditationRequestSerializer, compute_checklist_scores
from core.services.activity_log_service import ActivityLogService
from core.services.notification_service import NotificationService
from core.services.report_file_service import ReportFileService
from core.services.preopening_service import preparation_summary


User = get_user_model()


def build_grant_to_operate_number(cdc, issued_on):
    return f'GTO-LCN-{issued_on:%Y}-{cdc.id:04d}'


def add_years(value, years):
    try:
        return value.replace(year=value.year + years)
    except ValueError:
        return value.replace(month=2, day=28, year=value.year + years)


def build_grant_to_operate_pdf(request_obj, certificate_number, issued_on, validity_years=3, expiry_date=None):
    cdc = request_obj.cdc
    mayor_name = 'MARK DON VICTOR B. ALCALA'
    address = cdc.address or f'{cdc.barangay.name}, Lucena City, Quezon'
    level_text = request_obj.eligibility_result or 'Level 1 Recognition - Satisfactory Rating'
    score_line = f'Assessment Score: {request_obj.total_score or 0} / {request_obj.max_score or 210} ({float(request_obj.percentage or 0):.1f}%)'
    expiry_line = (
        f'Valid for {validity_years} Year{"s" if validity_years != 1 else ""} (Until {expiry_date.strftime("%B %d, %Y")})'
        if expiry_date
        else f'Valid for {validity_years} Years'
    )
    lines = [
        'Republic of the Philippines',
        'CITY GOVERNMENT OF LUCENA',
        'Office of the City Mayor — CSWDO',
        'Lucena City, Quezon, Philippines',
        '',
        f'Certificate No. {certificate_number}',
        '',
        'CERTIFICATE OF RECOGNITION',
        '(ECCD Council Standards for Center-Based Programs)',
        '',
        'is hereby conferred upon',
        '',
        cdc.name.upper(),
        address,
        '',
        level_text,
        score_line,
        expiry_line,
        '',
        'for demonstrating compliance with the Early Childhood Care and Development (ECCD)',
        'Council Standards and Guidelines for 0 to 4 Years Old Filipino Children.',
        '',
        f'Given this {issued_on.day} day of {issued_on.strftime("%B")}, {issued_on.year}',
        'in Lucena City, Quezon, Philippines.',
        '',
        '',
        mayor_name,
        'City Mayor',
    ]
    return ReportFileService._build_pdf_from_pages([lines])


def checklist_is_complete(answers, checklist):
    items = [
        checklist_item
        for section in (checklist or {}).get('sections', [])
        for checklist_item in section.get('items', [])
    ]
    if not items:
        return False, 0, 0

    answered = sum(1 for checklist_item in items if (answers or {}).get(checklist_item.get('id'), {}).get('compliance') in ('yes', 'no'))
    return answered == len(items), answered, len(items)


class AccreditationRequestViewSet(viewsets.ModelViewSet):
    serializer_class = AccreditationRequestSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'head', 'options']

    def get_object(self):
        item = super().get_object()
        if self.request.method == 'POST':
            # Serialize all workflow actions on this request. Avoid locking nullable joins.
            item = self.get_queryset().select_for_update(of=('self',)).get(pk=item.pk)
        return item

    def _require_state(self, item, allowed):
        if item.status not in allowed:
            raise ValidationError({'error': 'This request is no longer at the required workflow stage. Refresh and review its current status.'})

    def _validate_answers(self, answers, checklist):
        if not isinstance(answers, dict):
            raise ValidationError({'checklist_answers': 'Use a checklist answer object.'})
        ids = {row['id'] for section in checklist['sections'] for row in section['items']}
        for key, answer in answers.items():
            if key not in ids or not isinstance(answer, dict) or answer.get('compliance', '') not in ('', 'yes', 'no'):
                raise ValidationError({'checklist_answers': 'Use valid checklist items with yes (Complied) or no (Not Complied) compliance answers.'})

    def get_queryset(self):
        queryset = AccreditationRequest.objects.select_related(
            'cdc',
            'cdc__barangay',
            'requested_by',
            'staff_evaluator',
            'admin_approver',
        )
        user = self.request.user
        if user.role == 'cdw':
            return queryset.filter(cdc__assigned_cdw=user)
        if user.role == 'barangay':
            if user.barangay_id:
                return queryset.filter(cdc__barangay_id=user.barangay_id)
            return queryset.none()
        if user.role in ['staff', 'admin']:
            return queryset
        return queryset.none()

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        if request.user.role != 'cdw':
            return Response({'error': 'Only CDWs can submit accreditation requests.'}, status=status.HTTP_403_FORBIDDEN)

        cdc_id = serializers.IntegerField(min_value=1).run_validation(request.data.get('cdc'))
        cdc = CDC.objects.select_for_update(of=('self',)).filter(id=cdc_id, assigned_cdw=request.user).select_related('barangay').first()
        if not cdc:
            return Response({'error': 'You can only request accreditation for your assigned CDC.'}, status=status.HTTP_403_FORBIDDEN)

        existing = AccreditationRequest.objects.filter(
            cdc=cdc,
            status__in=['pending_review', 'under_evaluation', 'evaluated_by_staff', 'forwarded_to_admin', 'needs_revision'],
        ).first()
        if existing:
            if existing.status == 'needs_revision':
                return Response(
                    {'error': 'This CDC already has a request returned for revision. Please resubmit the existing request instead.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            return Response({'error': 'This CDC already has an active accreditation request.'}, status=status.HTTP_400_BAD_REQUEST)

        if not preparation_summary(cdc)['complete']:
            return Response({'error': 'Complete all six pre-opening sections and upload supporting evidence before requesting accreditation.'}, status=400)

        request_obj = AccreditationRequest.objects.create(
            cdc=cdc,
            requested_by=request.user,
            remarks=request.data.get('remarks', ''),
            status='pending_review',
            checklist_snapshot=get_accreditation_checklist(),
            passing_percentage=PASSING_PERCENTAGE,
        )
        cdc.accreditation_status = 'under_review'
        cdc.save(update_fields=['accreditation_status', 'updated_at'])
        ActivityLogService.log(
            request.user,
            'accreditation_request_submitted',
            f'Accreditation request submitted for {cdc.name}',
            target_type='accreditation_request',
            target_id=request_obj.id,
        )
        NotificationService.notify_accreditation_request_submitted(request_obj)
        return Response(self.get_serializer(request_obj).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        return Response({'error': 'Use workflow actions to update accreditation requests.'}, status=status.HTTP_405_METHOD_NOT_ALLOWED)

    def partial_update(self, request, *args, **kwargs):
        return Response({'error': 'Use workflow actions to update accreditation requests.'}, status=status.HTTP_405_METHOD_NOT_ALLOWED)

    @action(detail=False, methods=['get'], url_path='checklist-template')
    def checklist_template(self, request):
        return Response(get_accreditation_checklist())

    @action(detail=True, methods=['post'], url_path='start-evaluation')
    @transaction.atomic
    def start_evaluation(self, request, pk=None):
        item = self.get_object()
        if request.user.role != 'staff':
            return Response({'error': 'Only CSWDO Staff can start the evaluation.'}, status=status.HTTP_403_FORBIDDEN)
        self._require_state(item, ['pending_review', 'under_evaluation', 'needs_revision', 'evaluated_by_staff'])
        item.status = 'under_evaluation'
        item.staff_evaluator = request.user
        item.save(update_fields=['status', 'staff_evaluator', 'updated_at'])
        ActivityLogService.log(request.user, 'accreditation_evaluation_started', f'Evaluation started for {item.cdc.name}', 'accreditation_request', item.id)
        return Response(self.get_serializer(item).data)

    @action(detail=True, methods=['post'], url_path='save-checklist')
    @transaction.atomic
    def save_checklist(self, request, pk=None):
        item = self.get_object()
        if request.user.role != 'staff':
            return Response({'error': 'Only CSWDO Staff can save checklist evaluations.'}, status=status.HTTP_403_FORBIDDEN)
        self._require_state(item, ['pending_review', 'under_evaluation', 'needs_revision', 'evaluated_by_staff'])
        next_status = request.data.get('status', 'under_evaluation')
        if next_status not in ['under_evaluation', 'evaluated_by_staff']:
            raise ValidationError({'status': 'Use the forwarding or final-decision action to change workflow stages.'})
        self._validate_answers(request.data.get('checklist_answers', item.checklist_answers), item.checklist_snapshot or get_accreditation_checklist())
        scores = compute_checklist_scores(
            request.data.get('checklist_answers', item.checklist_answers),
            item.checklist_snapshot or get_accreditation_checklist(),
            item.passing_percentage,
        )
        item.checklist_answers = request.data.get('checklist_answers', item.checklist_answers)
        item.header_answers = request.data.get('header_answers', item.header_answers)
        item.closing_answers = request.data.get('closing_answers', item.closing_answers)
        item.staff_remarks = request.data.get('staff_remarks', item.staff_remarks)
        item.status = next_status
        item.staff_evaluator = request.user
        item.total_score = scores['total_score']
        item.max_score = scores['max_score']
        item.percentage = scores['percentage']
        item.eligibility_result = scores['eligibility_result']
        item.sections_needing_improvement = scores['sections_needing_improvement']
        item.staff_evaluated_at = timezone.now()
        item.save()
        ActivityLogService.log(request.user, 'accreditation_checklist_saved', f'Checklist saved for {item.cdc.name}', 'accreditation_request', item.id, {'percentage': item.percentage})
        return Response(self.get_serializer(item).data)

    @action(detail=True, methods=['post'], url_path='forward-to-admin')
    @transaction.atomic
    def forward_to_admin(self, request, pk=None):
        item = self.get_object()
        if request.user.role != 'staff':
            return Response({'error': 'Only CSWDO Staff can forward evaluations.'}, status=status.HTTP_403_FORBIDDEN)
        self._require_state(item, ['under_evaluation', 'evaluated_by_staff'])
        self._validate_answers(item.checklist_answers, item.checklist_snapshot or get_accreditation_checklist())
        if not item.checklist_answers:
            return Response({'error': 'Complete the accreditation checklist before forwarding to admin.'}, status=status.HTTP_400_BAD_REQUEST)
        complete, answered, total = checklist_is_complete(
            item.checklist_answers,
            item.checklist_snapshot or get_accreditation_checklist(),
        )
        if not complete:
            return Response(
                {'error': f'Complete all compliance fields before forwarding to admin. {answered}/{total} items completed.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        item.status = 'forwarded_to_admin'
        item.staff_evaluator = request.user
        item.staff_remarks = request.data.get('staff_remarks', item.staff_remarks)
        item.staff_evaluated_at = timezone.now()
        item.save(update_fields=['status', 'staff_evaluator', 'staff_remarks', 'staff_evaluated_at', 'updated_at'])
        ActivityLogService.log(request.user, 'accreditation_forwarded_to_admin', f'Evaluation forwarded for {item.cdc.name}', 'accreditation_request', item.id, {'status': item.status})
        NotificationService.notify_accreditation_forwarded_to_admin(item)
        return Response(self.get_serializer(item).data)

    @action(detail=True, methods=['post'], url_path='needs-revision')
    @transaction.atomic
    def needs_revision(self, request, pk=None):
        item = self.get_object()
        if request.user.role not in ['staff', 'admin']:
            return Response({'error': 'Only CSWDO users can request revisions.'}, status=status.HTTP_403_FORBIDDEN)
        self._require_state(item, ['pending_review', 'under_evaluation', 'evaluated_by_staff', 'forwarded_to_admin', 'needs_revision'])
        if not str(request.data.get('remarks', '')).strip():
            raise ValidationError({'remarks': 'Explain what needs correction.'})
        item.status = 'needs_revision'
        item.staff_remarks = request.data.get('remarks', item.staff_remarks)
        item.save(update_fields=['status', 'staff_remarks', 'updated_at'])
        ActivityLogService.log(request.user, 'accreditation_needs_revision', f'Revision requested for {item.cdc.name}', 'accreditation_request', item.id)
        NotificationService.notify_accreditation_returned_to_cdw(item)
        return Response(self.get_serializer(item).data)

    @action(detail=True, methods=['post'], url_path='resubmit')
    @transaction.atomic
    def resubmit(self, request, pk=None):
        item = self.get_object()
        if request.user.role != 'cdw' or item.cdc.assigned_cdw_id != request.user.id:
            return Response({'error': 'Only the assigned CDW can resubmit this accreditation request.'}, status=status.HTTP_403_FORBIDDEN)
        self._require_state(item, ['needs_revision'])
        cdc = CDC.objects.select_for_update().get(pk=item.cdc_id)
        if not (cdc.is_accredited and cdc.is_license_valid) and not preparation_summary(cdc)['complete']:
            return Response(
                {'error': 'Complete all six pre-opening sections and upload supporting evidence before resubmitting.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        remarks = str(request.data.get('remarks') or '').strip()
        if remarks:
            item.remarks = remarks
        item.status = 'pending_review'
        item.save(update_fields=['status', 'remarks', 'updated_at'])
        if not (cdc.is_accredited and cdc.is_license_valid):
            cdc.accreditation_status = 'under_review'
            cdc.save(update_fields=['accreditation_status', 'updated_at'])
        ActivityLogService.log(
            request.user,
            'accreditation_request_resubmitted',
            f'Accreditation request resubmitted for {cdc.name}',
            target_type='accreditation_request',
            target_id=item.id,
        )
        NotificationService.notify_accreditation_request_submitted(item)
        return Response(self.get_serializer(item).data)

    @action(detail=True, methods=['post'], url_path='admin-decision')
    @transaction.atomic
    def admin_decision(self, request, pk=None):
        item = self.get_object()
        if request.user.role != 'admin':
            return Response({'error': 'Only CSWDO Admin can issue the final decision.'}, status=status.HTTP_403_FORBIDDEN)
        decision = request.data.get('decision')
        remarks = request.data.get('remarks', '')
        if decision not in ['approved', 'rejected']:
            return Response({'error': 'Decision must be approved or rejected.'}, status=status.HTTP_400_BAD_REQUEST)

        if item.status in ['approved', 'rejected']:
            if item.status == decision:
                return Response(self.get_serializer(item).data)
            return Response({'error': 'A final decision has already been recorded. It cannot be overwritten.'}, status=409)
        self._require_state(item, ['forwarded_to_admin'])
        checklist = item.checklist_snapshot or get_accreditation_checklist()
        self._validate_answers(item.checklist_answers, checklist)
        complete, _, _ = checklist_is_complete(item.checklist_answers, checklist)
        scores = compute_checklist_scores(item.checklist_answers, checklist, item.passing_percentage)
        if decision == 'approved' and (not complete or scores['percentage'] < item.passing_percentage or scores['sections_needing_improvement']):
            raise ValidationError({'error': 'Approval requires a complete checklist, a passing total, and every section minimum.'})
        # Lock the center as well: different requests must not issue competing grants.
        cdc = CDC.objects.select_for_update().get(pk=item.cdc_id)
        item.cdc = cdc
        newer = AccreditationRequest.objects.filter(cdc=cdc, requested_at__gt=item.requested_at).exclude(status__in=['rejected', 'not_yet_eligible']).exists()
        if newer:
            raise ValidationError({'error': 'A newer request exists for this center. Review the latest request.'})

        item.total_score = scores['total_score']
        item.max_score = scores['max_score']
        item.percentage = scores['percentage']
        item.eligibility_result = scores['eligibility_result']
        item.sections_needing_improvement = scores['sections_needing_improvement']
        item.status = decision
        item.admin_approver = request.user
        item.admin_remarks = remarks
        item.final_decision_at = timezone.now()
        item.save(update_fields=['status', 'admin_approver', 'admin_remarks', 'final_decision_at', 'updated_at',
            'total_score', 'max_score', 'percentage', 'eligibility_result', 'sections_needing_improvement'])

        if decision == 'approved':
            issued_on = timezone.localdate()
            certificate_number = build_grant_to_operate_number(cdc, issued_on)
            validity_years = scores.get('validity_years') or 3
            recognition_level_short = scores.get('recognition_level_short') or 'Level 1'
            expiry_date = add_years(issued_on, validity_years)
            cdc.accreditation_status = 'accredited'
            cdc.is_accredited = True
            cdc.accreditation_date = issued_on
            cdc.accredited_by = request.user
            cdc.accreditation_notes = remarks or item.staff_remarks
            cdc.license_number = certificate_number
            cdc.license_expiry_date = expiry_date
            cdc.recognition_level = recognition_level_short
            cdc.save(update_fields=[
                'accreditation_status',
                'is_accredited',
                'accreditation_date',
                'accredited_by',
                'accreditation_notes',
                'license_number',
                'license_expiry_date',
                'recognition_level',
                'updated_at',
            ])
            permit_type = 'renewal' if cdc.permit_records.exists() else 'initial'
            PermitRecord.objects.create(
                cdc=cdc,
                application_date=issued_on,
                permit_type=permit_type,
                status='issued',
                issued_on=issued_on,
                expires_on=expiry_date,
                is_temporary=False,
                notes=f'Certificate of Recognition ({recognition_level_short} · {validity_years} yrs) issued via REQ-{item.id:04d}. {remarks or item.staff_remarks}',
                issued_by=request.user,
            )
            authority_document = AuthorityDocument.objects.create(
                cdc=cdc,
                document_type='authority_to_operate',
                title=f'Certificate of Recognition ({recognition_level_short})',
                document_number=certificate_number,
                issued_on=issued_on,
                expires_on=expiry_date,
                notes=f'Automatically generated after CSWDO Admin approval ({scores["eligibility_result"]}, valid {validity_years} years).',
                verified_by=request.user,
            )
            authority_document.file.save(
                f'certificate_of_recognition_{certificate_number}.pdf',
                ContentFile(build_grant_to_operate_pdf(item, certificate_number, issued_on, validity_years, expiry_date)),
                save=True,
            )
        else:
            has_active_grant = cdc.is_accredited and cdc.accreditation_status == 'accredited' and cdc.is_license_valid
            if has_active_grant:
                # Renewal rejection must not revoke an active, unexpired Grant to Operate.
                cdc.accreditation_notes = remarks or cdc.accreditation_notes
                cdc.save(update_fields=['accreditation_notes', 'updated_at'])
            else:
                cdc.accreditation_status = 'rejected'
                cdc.is_accredited = False
                cdc.accreditation_notes = remarks
                cdc.save(update_fields=['accreditation_status', 'is_accredited', 'accreditation_notes', 'updated_at'])

        ActivityLogService.log(request.user, f'accreditation_{decision}', f'Accreditation {decision} for {cdc.name}', 'accreditation_request', item.id)
        transaction.on_commit(lambda: NotificationService.notify_accreditation_decided(item), robust=True)
        return Response(self.get_serializer(item).data)

    @action(detail=True, methods=['get'], url_path='checklist-pdf')
    def checklist_pdf(self, request, pk=None):
        item = self.get_object()
        checklist = item.checklist_snapshot or get_accreditation_checklist()
        answers = item.checklist_answers or {}
        scores = compute_checklist_scores(answers, checklist, item.passing_percentage or 75)
        cdc = item.cdc
        brgy_name = cdc.barangay.name if cdc and cdc.barangay else 'Lucena City'

        all_lines = [
            'CITY GOVERNMENT OF LUCENA',
            'City Social Welfare and Development Office (CSWDO)',
            'OFFICIAL ECCD RECOGNITION ASSESSMENT CHECKLIST',
            '',
            f'Request No.: REQ-{item.id:04d}   |   Status: {item.get_status_display()}',
            f'Center: {cdc.name if cdc else ""}   |   Barangay: {brgy_name}',
            f'Address: {cdc.address if cdc else ""}',
            f'Score: {scores["total_score"]} / {scores["max_score"]} ({scores["percentage"]}%)   |   Result: {scores["eligibility_result"]}',
            f'License / Reg. No.: {(cdc.license_number if cdc else "") or "Pending"}   |   Valid Until: {cdc.license_expiry_date.isoformat() if cdc and cdc.license_expiry_date else "Pending"}',
            '--------------------------------------------------------------------------------',
        ]
        for idx, section in enumerate(checklist.get('sections', []), start=1):
            area_res = next((a for a in scores['area_results'] if a['id'] == section['id']), None)
            score_str = f"{area_res['score']}/{area_res['max_score']} ({area_res['percentage']}%)" if area_res else ''
            all_lines.append('')
            all_lines.append(f'AREA {idx}: {section.get("title", "")}  [{score_str}]')
            for ind in section.get('items', []):
                ans = answers.get(ind['id']) or {}
                comp = ans.get('compliance', '')
                mark = '[YES - 1 pt]' if comp == 'yes' else '[NO  - 0 pt]' if comp == 'no' else '[UNRATED]'
                label = str(ind.get('label', '')).replace('\n', ' ').strip()
                if len(label) > 82:
                    label = label[:79] + '...'
                all_lines.append(f'  {ind.get("number", "")}. {mark} {label}')
                rem = str(ans.get('remarks', '')).strip()
                if rem:
                    all_lines.append(f'       Remarks: {rem[:85]}')

        if item.staff_remarks or item.admin_remarks:
            all_lines.append('')
            all_lines.append('--------------------------------------------------------------------------------')
            if item.staff_remarks:
                all_lines.append(f'Staff Evaluator Remarks: {item.staff_remarks[:100]}')
            if item.admin_remarks:
                all_lines.append(f'Admin Decision Remarks: {item.admin_remarks[:100]}')

        # Split into clean 46-line PDF pages
        pages = [all_lines[i:i + 46] for i in range(0, len(all_lines), 46)] or [all_lines]
        pdf_bytes = ReportFileService._build_pdf_from_pages(pages)
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="ECCD_Assessment_Checklist_REQ-{item.id:04d}.pdf"'
        return response
