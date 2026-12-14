from datetime import timedelta
from django.db import migrations
from django.utils import timezone


def seed_recent_attendance(apps, schema_editor):
    CDC = apps.get_model('core', 'CDC')
    Child = apps.get_model('core', 'Child')
    ChildAttendance = apps.get_model('core', 'ChildAttendance')

    # Skip empty test databases and avoid duplicating if already seeded
    if CDC.objects.count() < 5 or ChildAttendance.objects.exists():
        return

    today = timezone.localdate()
    school_days = []
    cursor = today
    while len(school_days) < 10:
        if cursor.weekday() < 5:  # Mon-Fri
            school_days.append(cursor)
        cursor -= timedelta(days=1)

    enrolled_children = list(
        Child.objects.filter(current_status='enrolled', cdc__isnull=False)
        .select_related('cdc')
        .only('id', 'cdc_id', 'cdc__assigned_cdw_id')
    )
    if not enrolled_children:
        return

    excused_notes = ['Mild fever (parent informed)', 'Family errand', 'Checkup at barangay health station']
    to_create = []
    for day_idx, day in enumerate(school_days):
        for child in enrolled_children:
            bucket = (child.id * 17 + day_idx * 13) % 25
            if bucket == 0:
                status = 'absent'
                remarks = 'Unexcused absence — CDW to follow up'
            elif bucket == 1:
                status = 'excused'
                remarks = excused_notes[(child.id + day_idx) % len(excused_notes)]
            else:
                status = 'present'
                remarks = ''
            to_create.append(
                ChildAttendance(
                    child_id=child.id,
                    cdc_id=child.cdc_id,
                    date=day,
                    status=status,
                    remarks=remarks,
                    recorded_by_id=child.cdc.assigned_cdw_id if child.cdc else None,
                )
            )

    ChildAttendance.objects.bulk_create(to_create, batch_size=1000, ignore_conflicts=True)


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0070_child_attendance'),
    ]

    operations = [
        migrations.RunPython(seed_recent_attendance, migrations.RunPython.noop),
    ]
