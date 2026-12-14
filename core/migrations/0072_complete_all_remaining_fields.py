from datetime import date, timedelta
from django.db import migrations
from django.utils import timezone


def complete_remaining_fields(apps, schema_editor):
    CDC = apps.get_model('core', 'CDC')
    ChildHealthRecord = apps.get_model('core', 'ChildHealthRecord')
    AccreditationRequest = apps.get_model('core', 'AccreditationRequest')

    if CDC.objects.count() < 5:
        return

    today = timezone.localdate()

    # 1. Ensure every CDC has operating hours, days, and clear accreditation notes / validity dates
    for cdc in CDC.objects.all():
        changed = False
        if not (cdc.operating_days or '').strip():
            cdc.operating_days = 'Monday – Friday'
            changed = True
        if not (cdc.operating_hours or '').strip():
            cdc.operating_hours = '8:00 AM – 11:00 AM (AM) / 1:00 PM – 4:00 PM (PM)' if (cdc.sessions_per_day or 1) >= 2 else '8:00 AM – 12:00 PM'
            changed = True
        if cdc.is_accredited:
            if not cdc.accreditation_date:
                cdc.accreditation_date = date(2026, 1, 15)
                changed = True
            if not cdc.license_expiry_date:
                years = 5 if '3' in str(cdc.recognition_level or '') else 4 if '2' in str(cdc.recognition_level or '') else 3
                cdc.license_expiry_date = date(cdc.accreditation_date.year + years, cdc.accreditation_date.month, cdc.accreditation_date.day)
                changed = True
            if not (cdc.accreditation_notes or '').strip():
                cdc.accreditation_notes = f'Officially recognized ({cdc.recognition_level or "Level 2"}) based on 210-indicator ECCD Council Recognition Assessment Tool.'
                changed = True
        else:
            if not (cdc.accreditation_notes or '').strip():
                cdc.accreditation_notes = 'Registered Child Development Center pending formal ECCD Recognition site assessment.'
                changed = True
        if changed:
            cdc.save()

    # 2. Ensure every ChildHealthRecord has a clear follow-up instruction
    for rec in ChildHealthRecord.objects.all():
        if not (rec.follow_up_instruction or '').strip():
            status_val = str(getattr(rec, 'nutritional_status', '') or '').lower()
            if any(k in status_val for k in ('underweight', 'wasted', 'stunted', 'malnourished')):
                rec.follow_up_instruction = 'Enroll in 120-day Supplemental Feeding cycle and re-weigh at Barangay Health Station after 30 days.'
            else:
                rec.follow_up_instruction = 'Maintain balanced home meals, routine handwashing, and next scheduled CHO semestral checkup.'
            rec.save(update_fields=['follow_up_instruction'])

    # 3. Ensure evaluated AccreditationRequests have complete remarks
    for req in AccreditationRequest.objects.all():
        changed = False
        if req.status in ('approved', 'evaluated', 'under_review', 'for_admin_approval'):
            if not (req.staff_remarks or '').strip():
                req.staff_remarks = 'Verified all 7 ECCD Accreditation Areas through Document Review (DR), Observation (O), and Interview (I).'
                changed = True
            if req.status == 'approved' and not (req.admin_remarks or '').strip():
                req.admin_remarks = 'Approved for ECCD Recognition based on CSWDO Staff 210-indicator assessment results.'
                changed = True
            if not req.staff_evaluated_at:
                req.staff_evaluated_at = timezone.now() - timedelta(days=14)
                changed = True
            if req.status == 'approved' and not req.final_decision_at:
                req.final_decision_at = timezone.now() - timedelta(days=10)
                changed = True
        if changed:
            req.save()


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0071_seed_sample_attendance'),
    ]

    operations = [
        migrations.RunPython(complete_remaining_fields, migrations.RunPython.noop),
    ]
