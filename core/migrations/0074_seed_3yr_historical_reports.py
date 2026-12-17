from datetime import datetime
from zoneinfo import ZoneInfo
from django.db import migrations


FAST_GROWTH_BARANGAYS = {
    'Gulang-gulang', 'Dalahican', 'Isabang', 'Cotta', 'Market View', 'Ibabang Dupay', 'Domoit',
}


def seed_three_year_history(apps, schema_editor):
    CDC = apps.get_model('core', 'CDC')
    Child = apps.get_model('core', 'Child')
    Report = apps.get_model('core', 'Report')
    AcademicYear = apps.get_model('core', 'AcademicYear')
    User = apps.get_model('core', 'User')

    if CDC.objects.count() < 5:
        return

    ay_by_year = {}
    for ay in AcademicYear.objects.all():
        ay_by_year[ay.start_year] = ay

    fallback_user = User.objects.filter(role='admin').first() or User.objects.first()
    tz = ZoneInfo('Asia/Manila')

    for idx, cdc in enumerate(CDC.objects.select_related('barangay', 'assigned_cdw').order_by('id')):
        brgy_name = cdc.barangay.name if cdc.barangay else ''
        enrolled_now = Child.objects.filter(cdc=cdc, current_status='enrolled').count()

        # Keep brand-new / zero-enrollment centers without history so the 365-day safeguard stays demonstrable
        if enrolled_now == 0:
            continue

        # Natural per-barangay annual growth rate (varied, realistic)
        if brgy_name in FAST_GROWTH_BARANGAYS:
            step = 2.5 if (idx % 2 == 0) else 2.0
        else:
            step = 1.5 if (idx % 3 == 0) else 1.0

        # Compute realistic 2023, 2024, 2025 counts leading smoothly into enrolled_now (2026)
        wobble = 1 if (idx % 2 == 0) else 0
        val_2025 = max(5, int(round(enrolled_now - step)))
        val_2024 = max(4, int(round(enrolled_now - step * 2 - wobble)))
        val_2023 = max(3, int(round(enrolled_now - step * 3)))
        year_values = [(2023, val_2023), (2024, val_2024), (2025, val_2025)]

        submitter = cdc.assigned_cdw or fallback_user
        for yr, val in year_values:
            ay = ay_by_year.get(yr)
            existing = Report.objects.filter(
                cdc=cdc,
                report_type='form7',
                period_type='quarterly',
                quarter=3,
                year=yr,
            ).first()
            payload = {
                'daycare_age_range': [3, 4],
                'formData': {
                    'totalChildren': val,
                    'total_children': val,
                    'currentEnrollment': val,
                },
            }
            if existing:
                existing.status = 'approved'
                existing.payload = payload
                existing.save(update_fields=['status', 'payload'])
            else:
                Report.objects.create(
                    cdc=cdc,
                    academic_year=ay,
                    submitted_by=submitter,
                    report_type='form7',
                    title=f'Q3 {yr} Form 7 Enrollment Summary — {cdc.name}',
                    summary=f'Historical approved Q3 {yr} enrollment record ({val} children aged 3–4).',
                    payload=payload,
                    period_type='quarterly',
                    quarter=3,
                    year=yr,
                    submitted_on=datetime(yr, 9, 30, 10, 0, tzinfo=tz),
                    status='approved',
                    is_complete=True,
                    is_on_time=True,
                )


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0073_realistic_25_30_capacity_and_sync'),
    ]

    operations = [
        migrations.RunPython(seed_three_year_history, migrations.RunPython.noop),
    ]
