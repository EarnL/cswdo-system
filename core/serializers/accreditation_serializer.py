from rest_framework import serializers

from core.accreditation_checklist import get_accreditation_checklist
from core.models import AccreditationRequest


def compute_checklist_scores(answers, checklist=None, passing_percentage=75):
    checklist = checklist or get_accreditation_checklist()
    answers = answers or {}
    total_score = 0
    max_score = float(checklist.get('total_max_score') or 0)
    sections_needing_improvement = []
    area_results = []

    for section in checklist['sections']:
        section_score = 0
        computed_section_max = sum(float(item.get('points') or 0) for item in section.get('items', []))
        section_max = float(section.get('max_score') or computed_section_max or 0)
        minimum_score = float(section.get('minimum_score') or (section_max * passing_percentage / 100))
        for item in section['items']:
            points = float(item.get('points') or 0)
            value = (answers.get(item['id']) or {}).get('compliance', '')
            if value == 'yes':
                total_score += points
                section_score += points
        section_percentage = (section_score / section_max * 100) if section_max else 0
        area_status = 'Complied With Requirements' if section_score >= minimum_score else 'Not Complied With Requirements'
        area_results.append({
            'id': section['id'],
            'title': section['title'],
            'score': round(section_score, 2),
            'max_score': round(section_max, 2),
            'minimum_score': round(minimum_score, 2),
            'percentage': round(section_percentage, 1),
            'rating': area_status,
        })
        if area_status != 'Complied With Requirements':
            sections_needing_improvement.append({
                'id': section['id'],
                'title': section['title'],
                'percentage': round(section_percentage, 1),
            })

    if not max_score:
        max_score = sum(
            float(section.get('max_score') or sum(float(item.get('points') or 0) for item in section.get('items', [])) or 0)
            for section in checklist['sections']
        )
    percentage = (total_score / max_score * 100) if max_score else 0
    eligible = percentage >= passing_percentage and not sections_needing_improvement
    if not eligible:
        recognition = 'Not Yet Eligible'
        level_short = 'Not Yet Eligible'
        validity_years = 0
    elif total_score >= 201:
        recognition = 'Level 3 Recognition - Outstanding Rating'
        level_short = 'Level 3'
        validity_years = 5
    elif total_score >= 180:
        recognition = 'Level 2 Recognition - Very Satisfactory Rating'
        level_short = 'Level 2'
        validity_years = 4
    else:
        recognition = 'Level 1 Recognition - Satisfactory Rating'
        level_short = 'Level 1'
        validity_years = 3
    return {
        'total_score': round(total_score, 2),
        'max_score': round(max_score, 2),
        'percentage': round(percentage, 2),
        'eligibility_result': recognition,
        'recognition_level_short': level_short,
        'validity_years': validity_years,
        'sections_needing_improvement': sections_needing_improvement,
        'area_results': area_results,
    }


class AccreditationRequestSerializer(serializers.ModelSerializer):
    cdc_name = serializers.CharField(source='cdc.name', read_only=True)
    cdc_address = serializers.CharField(source='cdc.address', read_only=True)
    barangay_name = serializers.CharField(source='cdc.barangay.name', read_only=True)
    certificate_number = serializers.CharField(source='cdc.license_number', read_only=True)
    grant_issued_on = serializers.DateField(source='cdc.accreditation_date', read_only=True)
    grant_expires_on = serializers.DateField(source='cdc.license_expiry_date', read_only=True)
    cdw_name = serializers.CharField(source='requested_by.username', read_only=True)
    requested_by_name = serializers.CharField(source='requested_by.username', read_only=True)
    staff_evaluator_name = serializers.CharField(source='staff_evaluator.username', read_only=True)
    admin_approver_name = serializers.CharField(source='admin_approver.username', read_only=True)
    status_label = serializers.CharField(source='get_status_display', read_only=True)
    area_results = serializers.SerializerMethodField()
    validity_years = serializers.SerializerMethodField()
    recognition_level_short = serializers.SerializerMethodField()

    def _computed_scores(self, obj):
        cache = getattr(obj, '_cached_computed_scores', None)
        if cache is None:
            checklist = obj.checklist_snapshot or get_accreditation_checklist()
            cache = compute_checklist_scores(obj.checklist_answers or {}, checklist, obj.passing_percentage or 75)
            obj._cached_computed_scores = cache
        return cache

    def get_area_results(self, obj):
        if not obj.checklist_answers:
            return []
        return self._computed_scores(obj)['area_results']

    def get_validity_years(self, obj):
        if not obj.checklist_answers:
            return 0
        return self._computed_scores(obj)['validity_years']

    def get_recognition_level_short(self, obj):
        if obj.cdc and obj.cdc.recognition_level and obj.status == 'approved':
            return obj.cdc.recognition_level
        if not obj.checklist_answers:
            return ''
        return self._computed_scores(obj)['recognition_level_short']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        cdc = getattr(instance, 'cdc', None)
        if cdc:
            existing = dict(data.get('header_answers') or {})
            brgy_name = cdc.barangay.name if getattr(cdc, 'barangay', None) else ''
            cdw_user = getattr(cdc, 'assigned_cdw', None) or getattr(instance, 'requested_by', None)
            cdw_full = f'{cdw_user.first_name} {cdw_user.last_name}'.strip() if cdw_user else ''
            cdw_label = cdw_full or getattr(cdc, 'contact_person', '') or (cdw_user.username if cdw_user else '')
            address_parts = [p for p in [cdc.address, f'Barangay {brgy_name}' if brgy_name and brgy_name.lower() not in (cdc.address or '').lower() else '', 'Lucena City' if 'lucena' not in (cdc.address or '').lower() else ''] if p]
            prior_requests = AccreditationRequest.objects.filter(cdc=cdc).exclude(pk=instance.pk).exists()
            app_status = 'Renewal' if cdc.is_accredited else ('Re-application' if prior_requests else 'New application')
            defaults = {
                'application_status': app_status,
                'source_of_funds': ['Local Government Unit (LGU)'],
                'cdc_lc_name': cdc.name or '',
                'address': ', '.join(address_parts),
                'date_established': cdc.establishment_date.isoformat() if getattr(cdc, 'establishment_date', None) else '',
                'cdt_cdw_name_age': cdw_label,
                'cmswdo_focal_person': 'Elena Reyes — CSWDO Head / ECCD Focal Person',
                'telephone_mobile_fax': cdc.contact_number or (getattr(cdw_user, 'phone_number', '') if cdw_user else '') or '',
                'email_address': cdc.email or (getattr(cdw_user, 'email', '') if cdw_user else '') or '',
                'registration_license_no': cdc.license_number or 'Pending Issuance',
            }
            for key, val in defaults.items():
                cur = existing.get(key)
                if cur is None or cur == '' or cur == []:
                    existing[key] = val
            data['header_answers'] = existing
        return data

    class Meta:
        model = AccreditationRequest
        fields = '__all__'
        read_only_fields = (
            'requested_by',
            'staff_evaluator',
            'admin_approver',
            'total_score',
            'max_score',
            'percentage',
            'eligibility_result',
            'sections_needing_improvement',
            'requested_at',
            'created_at',
            'updated_at',
            'staff_evaluated_at',
            'final_decision_at',
        )
