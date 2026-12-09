from pathlib import Path
from rest_framework import serializers

from core.models import (
    CDCRegistrationRequest,
    ESSENTIAL_ELEMENTS_TEMPLATE,
    PRIVATE_PERMIT_ELEMENTS_TEMPLATE,
)


ALLOWED_UPLOAD_EXTENSIONS = {'.pdf', '.jpg', '.jpeg', '.png'}
MAX_UPLOAD_SIZE = 10 * 1024 * 1024


def validate_registration_file(value):
    if not value:
        return value
    if value.size > MAX_UPLOAD_SIZE:
        raise serializers.ValidationError('Choose a file smaller than 10 MB.')
    if Path(value.name).suffix.lower() not in ALLOWED_UPLOAD_EXTENSIONS:
        raise serializers.ValidationError('Choose a PDF, JPG, or PNG file.')
    return value


class CDCRegistrationRequestSerializer(serializers.ModelSerializer):
    barangay_name = serializers.CharField(source='barangay.name', read_only=True)
    submitted_by_name = serializers.SerializerMethodField()
    staff_reviewer_name = serializers.CharField(source='staff_reviewer.username', read_only=True)
    admin_approver_name = serializers.CharField(source='admin_approver.username', read_only=True)
    approved_cdc_name = serializers.CharField(source='approved_cdc.name', read_only=True)
    status_label = serializers.CharField(source='get_status_display', read_only=True)
    cdc_type_label = serializers.CharField(source='get_cdc_type_display', read_only=True)
    endorsement_filename = serializers.SerializerMethodField()
    facility_photo_filename = serializers.SerializerMethodField()
    additional_document_filename = serializers.SerializerMethodField()
    essential_elements_summary = serializers.SerializerMethodField()

    class Meta:
        model = CDCRegistrationRequest
        fields = '__all__'
        read_only_fields = (
            'submitted_by',
            'status',
            'staff_reviewer',
            'staff_remarks',
            'staff_reviewed_at',
            'admin_approver',
            'admin_remarks',
            'final_decision_at',
            'approved_cdc',
            'created_at',
            'updated_at',
        )

    def get_submitted_by_name(self, obj):
        if not obj.submitted_by:
            return ''
        full = f'{obj.submitted_by.first_name} {obj.submitted_by.last_name}'.strip()
        return full or obj.submitted_by.username

    def get_endorsement_filename(self, obj):
        return Path(obj.endorsement_file.name).name if obj.endorsement_file else ''

    def get_facility_photo_filename(self, obj):
        return Path(obj.facility_photo.name).name if obj.facility_photo else ''

    def get_additional_document_filename(self, obj):
        return Path(obj.additional_document.name).name if obj.additional_document else ''

    def get_essential_elements_summary(self, obj):
        template = (
            ESSENTIAL_ELEMENTS_TEMPLATE
            if obj.cdc_type == 'public'
            else PRIVATE_PERMIT_ELEMENTS_TEMPLATE
        )
        answers = obj.essential_elements if isinstance(obj.essential_elements, dict) else {}
        items = []
        yes_count = 0
        answered_count = 0
        for row in template:
            entry = answers.get(row['id']) or {}
            answer = entry.get('answer', '') if isinstance(entry, dict) else str(entry or '')
            remarks = entry.get('remarks', '') if isinstance(entry, dict) else ''
            if answer in ('yes', 'no'):
                answered_count += 1
            if answer == 'yes':
                yes_count += 1
            items.append({
                **row,
                'answer': answer,
                'remarks': remarks,
            })
        return {
            'items': items,
            'total': len(template),
            'answered': answered_count,
            'yes_count': yes_count,
            'complete': answered_count == len(template),
        }

    def validate_endorsement_file(self, value):
        return validate_registration_file(value)

    def validate_facility_photo(self, value):
        return validate_registration_file(value)

    def validate_additional_document(self, value):
        return validate_registration_file(value)

    def validate_max_capacity(self, value):
        if value is not None and value <= 0:
            raise serializers.ValidationError('Capacity must be greater than zero.')
        return value

    def validate_capacity_per_session(self, value):
        if value is not None and value <= 0:
            raise serializers.ValidationError('Capacity per session must be greater than zero.')
        return value

    def validate_sessions_per_day(self, value):
        if value is not None and value <= 0:
            raise serializers.ValidationError('Sessions per day must be greater than zero.')
        return value
