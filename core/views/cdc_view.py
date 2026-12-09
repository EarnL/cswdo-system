from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.db.models import Prefetch
from django.utils import timezone
from datetime import date, datetime
from decimal import Decimal
from core.models import (
    AnnualEvaluation,
    AuthorityDocument,
    CDC,
    CDCAuditLog,
    ChildAssessmentRecord,
    ChildHealthRecord,
    ChildProtectionRecord,
    CurriculumPlan,
    EmergencyReadiness,
    InteractionObservation,
    PermitRecord,
    PhysicalEnvironmentAssessment,
    SafetyIncident,
    StaffProfile,
    StaffSchedule,
    StaffTrainingRecord,
    SupervisoryVisit,
)
from core.serializers import CDCSerializer, CDCDetailSerializer
from core.services.data_integration_service import DataIntegrationService
from core.permissions import PlanningReadOnlyAuthenticated

class CDCViewSet(viewsets.ModelViewSet):
    queryset = CDC.objects.select_related(
        'barangay',
        'accredited_by',
        'assigned_cdw',
    ).prefetch_related(
        'preopening_requirements',
        'accreditation_requests',
        Prefetch('authority_documents', queryset=AuthorityDocument.objects.select_related('cdc', 'verified_by')),
        Prefetch('permit_records', queryset=PermitRecord.objects.select_related('cdc', 'issued_by')),
        Prefetch('annual_evaluations', queryset=AnnualEvaluation.objects.select_related('cdc', 'evaluated_by')),
        Prefetch('supervisory_visits', queryset=SupervisoryVisit.objects.select_related('cdc', 'supervisor')),
        Prefetch('child_health_records', queryset=ChildHealthRecord.objects.select_related('cdc__barangay', 'child', 'recorded_by', 'verified_by')),
        Prefetch('emergency_readiness_records', queryset=EmergencyReadiness.objects.select_related('cdc', 'assessed_by')),
        Prefetch('safety_incidents', queryset=SafetyIncident.objects.select_related('cdc', 'child', 'reported_by')),
        Prefetch('child_protection_records', queryset=ChildProtectionRecord.objects.select_related('cdc', 'reviewed_by')),
        Prefetch('physical_environment_assessments', queryset=PhysicalEnvironmentAssessment.objects.select_related('cdc', 'assessed_by')),
        Prefetch('staff_profiles', queryset=StaffProfile.objects.select_related('cdc', 'linked_user', 'recorded_by')),
        Prefetch('staff_training_records', queryset=StaffTrainingRecord.objects.select_related('cdc', 'staff_profile', 'recorded_by')),
        Prefetch('interaction_observations', queryset=InteractionObservation.objects.select_related('cdc', 'observed_by')),
        Prefetch('curriculum_plans', queryset=CurriculumPlan.objects.select_related('cdc__barangay', 'guide', 'recorded_by', 'reviewed_by')),
        Prefetch('child_assessment_records', queryset=ChildAssessmentRecord.objects.select_related('cdc', 'child', 'assessed_by')),
        Prefetch('staff_schedules', queryset=StaffSchedule.objects.select_related('cdc', 'recorded_by')),
        'child_set',
        Prefetch('audit_logs', queryset=CDCAuditLog.objects.select_related('actor')),
    )
    serializer_class = CDCSerializer
    permission_classes = [PlanningReadOnlyAuthenticated]

    def get_queryset(self):
        if self.action == 'list' and self.request.query_params.get('compact') in ['true', '1']:
            queryset = CDC.objects.select_related('barangay', 'assigned_cdw').all()
        else:
            queryset = super().get_queryset()
        if self.request.user.role == 'cdw':
            queryset = queryset.filter(assigned_cdw=self.request.user)
        elif self.request.user.role == 'barangay':
            if self.request.user.barangay_id:
                queryset = queryset.filter(barangay_id=self.request.user.barangay_id)
            else:
                queryset = queryset.none()
        return queryset

    @action(detail=True, methods=['get'], url_path='complete-record')
    def complete_record(self, request, pk=None):
        if request.user.role != 'admin':
            return Response({'detail': 'Only CSWDO Admin can download the complete official record.'}, status=status.HTTP_403_FORBIDDEN)
        from core.services.cdc_record_export import complete_cdc_record
        response = Response(complete_cdc_record(self.get_object(), self.get_serializer_context()))
        response['Cache-Control'] = 'no-store'
        return response

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return CDCDetailSerializer
        return CDCSerializer

    def get_permissions(self):
        """Allow read access to authenticated users and restrict management actions."""
        if self.action in ['list', 'retrieve', 'pending_accreditation', 'expired_licenses']:
            return [PlanningReadOnlyAuthenticated()]
        return [PlanningReadOnlyAuthenticated()]

    def list(self, request, *args, **kwargs):
        assigned_to_me = request.query_params.get('assigned_to_me')
        compact = request.query_params.get('compact') in ['true', '1']
        queryset = self.get_queryset()

        if assigned_to_me in ['true', '1'] and request.user.is_authenticated:
            queryset = queryset.filter(assigned_cdw=request.user)

        if compact:
            rows = [
                {
                    'id': cdc.id,
                    'name': cdc.name,
                    'barangay': cdc.barangay_id,
                    'barangay_name': cdc.barangay.name if cdc.barangay else '',
                    'assigned_cdw': cdc.assigned_cdw_id,
                    'assigned_cdw_name': cdc.assigned_cdw.username if cdc.assigned_cdw else None,
                    'current_enrollment': cdc.current_enrollment,
                    'effective_capacity': cdc.effective_capacity,
                    'max_capacity': cdc.max_capacity,
                    'capacity_per_session': cdc.capacity_per_session,
                    'sessions_per_day': cdc.sessions_per_day,
                    'is_accredited': cdc.is_accredited,
                    'accreditation_status': cdc.accreditation_status,
                }
                for cdc in queryset
            ]
            return Response(rows)

        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)

        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    def _serialize_audit_value(self, value):
        if hasattr(value, 'pk') and hasattr(value, '_meta'):
            return {
                'id': value.pk,
                'label': str(value),
            }
        if isinstance(value, (datetime, date)):
            return value.isoformat()
        if isinstance(value, Decimal):
            return float(value)
        return value

    def _capture_field_values(self, instance, fields):
        return {
            field: self._serialize_audit_value(getattr(instance, field))
            for field in fields
        }

    def _build_field_changes(self, before_values, instance, fields):
        changes = {}
        for field in fields:
            previous = before_values.get(field)
            current = self._serialize_audit_value(getattr(instance, field))
            if previous != current:
                changes[field] = {
                    'from': previous,
                    'to': current,
                }
        return changes

    def _log_cdc_activity(self, cdc, actor, action, summary, field_changes=None):
        CDCAuditLog.objects.create(
            cdc=cdc,
            actor=actor if actor and actor.is_authenticated else None,
            action=action,
            summary=summary,
            field_changes=field_changes or {},
        )

    def perform_create(self, serializer):
        cdc = serializer.save()
        field_changes = {}
        for field in serializer.validated_data.keys():
            current = self._serialize_audit_value(getattr(cdc, field))
            if current not in [None, '', [], {}]:
                field_changes[field] = {
                    'from': None,
                    'to': current,
                }
        self._log_cdc_activity(
            cdc=cdc,
            actor=self.request.user,
            action='created',
            summary='CDC record created.',
            field_changes=field_changes,
        )
        try:
            DataIntegrationService._calculate_gap_analysis(cdc.barangay)
            DataIntegrationService._generate_snp_recommendation(cdc.barangay)
        except Exception:
            pass

    def perform_update(self, serializer):
        tracked_fields = list(serializer.validated_data.keys())
        before_values = self._capture_field_values(serializer.instance, tracked_fields)
        cdc = serializer.save()
        field_changes = self._build_field_changes(before_values, cdc, tracked_fields)
        if field_changes:
            self._log_cdc_activity(
                cdc=cdc,
                actor=self.request.user,
                action='updated',
                summary='CDC record updated.',
                field_changes=field_changes,
            )
        try:
            DataIntegrationService._calculate_gap_analysis(cdc.barangay)
            DataIntegrationService._generate_snp_recommendation(cdc.barangay)
        except Exception:
            pass

    def _reject_staff_cdw_reassignment(self, request, instance=None):
        if request.user.role == 'admin' or 'assigned_cdw' not in request.data:
            return None
        raw_val = request.data.get('assigned_cdw')
        normalized = None if raw_val in (None, '') else str(raw_val)
        current = None if (instance is None or instance.assigned_cdw_id is None) else str(instance.assigned_cdw_id)
        if normalized != current:
            return Response(
                {'error': 'Only CSWDO Admin can assign or reassign a CDW to a CDC.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        return None

    def create(self, request, *args, **kwargs):
        """CSWDO staff encode CDC records; admins retain final control and may provision a CDW account atomically."""
        if request.user.role not in ['admin', 'staff']:
            return Response(
                {'error': 'Only CSWDO staff or administrators can register new CDCs'},
                status=status.HTTP_403_FORBIDDEN
            )
        denied = self._reject_staff_cdw_reassignment(request)
        if denied:
            return denied

        create_cdw_payload = request.data.get('create_cdw_account') if isinstance(request.data, dict) else None
        if create_cdw_payload:
            if request.user.role != 'admin':
                return Response(
                    {'error': 'Only CSWDO Admin can create a CDW account during CDC registration.'},
                    status=status.HTTP_403_FORBIDDEN,
                )
            from django.db import transaction
            from core.views.cdc_registration_view import create_cdw_user_from_payload

            with transaction.atomic():
                cdw_user = create_cdw_user_from_payload(create_cdw_payload, request.user)
                mutable_data = dict(request.data)
                mutable_data.pop('create_cdw_account', None)
                mutable_data['assigned_cdw'] = cdw_user.id
                serializer = self.get_serializer(data=mutable_data)
                serializer.is_valid(raise_exception=True)
                self.perform_create(serializer)
                response_data = dict(serializer.data)
                response_data['created_cdw_account'] = {
                    'id': cdw_user.id,
                    'username': cdw_user.username,
                    'email': cdw_user.email,
                    'full_name': f'{cdw_user.first_name} {cdw_user.last_name}'.strip() or cdw_user.username,
                    'role': 'cdw',
                }
                headers = self.get_success_headers(serializer.data)
                return Response(response_data, status=status.HTTP_201_CREATED, headers=headers)

        return super().create(request, *args, **kwargs)

    def update(self, request, *args, **kwargs):
        if request.user.role not in ['admin', 'staff']:
            return Response(
                {'error': 'Only CSWDO staff or administrators can update CDC records'},
                status=status.HTTP_403_FORBIDDEN
            )
        denied = self._reject_staff_cdw_reassignment(request, self.get_object())
        if denied:
            return denied
        return super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        if request.user.role not in ['admin', 'staff']:
            return Response(
                {'error': 'Only CSWDO staff or administrators can update CDC records'},
                status=status.HTTP_403_FORBIDDEN
            )
        denied = self._reject_staff_cdw_reassignment(request, self.get_object())
        if denied:
            return denied
        return super().partial_update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        if request.user.role != 'admin':
            return Response(
                {'error': 'Only administrators can delete CDC records'},
                status=status.HTTP_403_FORBIDDEN
            )
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=['post'], permission_classes=[PlanningReadOnlyAuthenticated])
    def accredit(self, request, pk=None):
        """Retained URL: authorization must use the evaluated request workflow."""
        if request.user.role != 'admin':
            return Response({'error': 'Only CSWDO Admin can issue accreditation decisions.'}, status=403)
        return Response({'error': 'Use the accreditation request admin-decision action after Staff evaluation. Direct grant issuance is disabled.'}, status=405)

    @action(detail=True, methods=['post'], permission_classes=[PlanningReadOnlyAuthenticated])
    def request_accreditation(self, request, pk=None):
        """Retained URL: preparation and duplicate checks live in the request API."""
        return Response({'error': 'Submit through /api/accreditation-requests/ after completing pre-opening preparation.'}, status=405)

    @action(detail=False, methods=['get'])
    def pending_accreditation(self, request):
        """Get all CDCs pending accreditation"""
        cdcs = self.get_queryset().filter(accreditation_status__in=['pending', 'under_review', 'expired'])
        serializer = self.get_serializer(cdcs, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['get'])
    def expired_licenses(self, request):
        """Get all CDCs with expired licenses"""
        cdcs = self.get_queryset().filter(accreditation_status='expired')
        serializer = self.get_serializer(cdcs, many=True)
        return Response(serializer.data)
