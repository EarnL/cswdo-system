from datetime import date, timedelta
from math import ceil
from django.db import migrations
from django.utils import timezone


FIRST_NAMES_M = [
    'Liam', 'Nathan', 'Mateo', 'Gabriel', 'Lucas', 'Jacob', 'Ethan', 'Noah',
    'Miguel', 'Rafael', 'Julian', 'Enzo', 'Marco', 'Paolo', 'Angelo', 'Caleb',
]
FIRST_NAMES_F = [
    'Sofia', 'Chloe', 'Althea', 'Samantha', 'Zoe', 'Hannah', 'Mikaela', 'Bianca',
    'Ysabel', 'Andrea', 'Camille', 'Tricia', 'Nicole', 'Jillian', 'Katrina', 'Elise',
]
LAST_NAMES = [
    'Santos', 'Reyes', 'Cruz', 'Bautista', 'Ocampo', 'Garcia', 'Mendoza', 'Torres',
    'Tomas', 'Andres', 'Marquez', 'Castillo', 'Villanueva', 'Ramos', 'Aquino', 'Valdez',
    'De Guzman', 'Soriano', 'Panganiban', 'Enriquez', 'Cabrera', 'Flores', 'Aguilar', 'Salazar',
]
BLOOD_TYPES = ['O+', 'A+', 'B+', 'AB+']

# Realistic CSWDO capacities (strictly 25 or 30 slots per CDC, 1 session/day)
LARGE_30_BARANGAYS = {
    'Cotta', 'Dalahican', 'Ibabang Dupay', 'Ibabang Iyam', 'Isabang',
    'Market View', 'Mayao Crossing', 'Mayao Castillo', 'Bocohan', 'Barra',
    'Ilayang Dupay', 'Ilayang Iyam',
}

# Target realistic enrollment per barangay to exercise all Map Objectives (2a-2e) & Predictive (3a-3c)
TARGET_ENROLLMENT = {
    'Gulang-gulang': 32,   # 32/25 = 128% (Overpopulated + >1:25 ratio)
    'Dalahican': 34,       # 34/30 = 113% (Overpopulated + >1:25 ratio)
    'Isabang': 31,         # 31/30 = 103% (Overpopulated + >1:25 ratio)
    'Cotta': 27,           # 27/30 = 90%  (Near Capacity)
    'Market View': 27,     # 27/30 = 90%  (Near Capacity)
    'Ibabang Dupay': 26,   # 26/30 = 87%  (Near Capacity)
    'Domoit': 22,          # 22/25 = 88%  (Near Capacity)
    'Ransohan': 0,         # Brand-new pending CDC (0 students yet)
    'Barangay 11': 0,      # Expired / inactive
    'Ibabang Iyam': 0,     # Under review / pre-enrollment
}


def apply_realistic_capacity_and_sync(apps, schema_editor):
    CDC = apps.get_model('core', 'CDC')
    Child = apps.get_model('core', 'Child')
    ChildAttendance = apps.get_model('core', 'ChildAttendance')
    AcademicYear = apps.get_model('core', 'AcademicYear')
    BarangayPopulationMetrics = apps.get_model('core', 'BarangayPopulationMetrics')
    EnrollmentData = apps.get_model('core', 'EnrollmentData')
    ChildrenGapAnalysis = apps.get_model('core', 'ChildrenGapAnalysis')
    Report = apps.get_model('core', 'Report')

    if CDC.objects.count() < 5:
        return

    today = timezone.localdate()
    current_ay = AcademicYear.objects.filter(is_active=True).first() or AcademicYear.objects.order_by('-id').first()

    # Build last 10 school days for attendance of newly created children
    school_days = []
    cursor = today
    while len(school_days) < 10:
        if cursor.weekday() < 5:
            school_days.append(cursor)
        cursor -= timedelta(days=1)

    new_children_for_attendance = []

    for idx, cdc in enumerate(CDC.objects.select_related('barangay').order_by('id')):
        brgy = cdc.barangay
        brgy_name = brgy.name if brgy else ''
        new_cap = 30 if brgy_name in LARGE_30_BARANGAYS else 25

        # Update capacity strictly to 25 or 30
        cdc.max_capacity = new_cap
        cdc.capacity_per_session = new_cap
        cdc.sessions_per_day = 1

        old_enrolled = Child.objects.filter(cdc=cdc, current_status='enrolled').count()
        if brgy_name in TARGET_ENROLLMENT:
            target = TARGET_ENROLLMENT[brgy_name]
        else:
            # Healthy active class size between 16 and 21 (64%-84% of 25-30 slots)
            target = 16 + (idx % 6)

        if target > old_enrolled:
            need = target - old_enrolled
            for n in range(need):
                seq = cdc.id * 100 + old_enrolled + n + 1
                is_female = (seq % 2 == 0)
                first = FIRST_NAMES_F[seq % len(FIRST_NAMES_F)] if is_female else FIRST_NAMES_M[seq % len(FIRST_NAMES_M)]
                last = LAST_NAMES[(seq * 3 + idx) % len(LAST_NAMES)]
                age_yrs = 3 if (seq % 2 == 0) else 4
                dob = date(today.year - age_yrs, ((seq % 11) + 1), ((seq % 26) + 1))
                height = round(94.0 + (age_yrs - 3) * 6.5 + (seq % 6), 1)
                weight = round(14.2 + (age_yrs - 3) * 2.1 + (seq % 4) * 0.4, 1)
                bmi = round(weight / ((height / 100.0) ** 2), 1)
                guardian_first = FIRST_NAMES_F[(seq + 5) % len(FIRST_NAMES_F)]
                father_first = FIRST_NAMES_M[(seq + 3) % len(FIRST_NAMES_M)]
                child = Child.objects.create(
                    cdc=cdc,
                    barangay=brgy,
                    academic_year=current_ay,
                    student_id=f'LC-{today.year}-{cdc.id:02d}{old_enrolled + n + 1:03d}',
                    name=f'{first} {last}',
                    first_name=first,
                    middle_name=LAST_NAMES[(seq + 7) % len(LAST_NAMES)],
                    last_name=last,
                    sex='female' if is_female else 'male',
                    date_of_birth=dob,
                    age=age_yrs,
                    place_of_birth='Lucena City, Quezon',
                    complete_address=f'Purok {(seq % 7) + 1}, Barangay {brgy_name}, Lucena City',
                    enrollment_date=date(today.year, 6, ((seq % 15) + 1)),
                    current_status='enrolled',
                    father_name=f'{father_first} {last}',
                    mother_name=f'{guardian_first} {last}',
                    guardian_name=f'{guardian_first} {last}',
                    guardian_relationship='Mother',
                    contact_number=f'09{(17 + (seq % 78)):02d}{(1000000 + (seq * 7919) % 8999999):07d}',
                    alternate_contact_number=f'09{(18 + (seq % 77)):02d}{(1000000 + (seq * 6131) % 8999999):07d}',
                    occupation='Self-Employed / LGU Resident',
                    emergency_contact_person=f'{father_first} {last}',
                    emergency_contact_number=f'09{(19 + (seq % 76)):02d}{(1000000 + (seq * 5233) % 8999999):07d}',
                    height=height,
                    weight=weight,
                    bmi=bmi,
                    blood_type=BLOOD_TYPES[seq % len(BLOOD_TYPES)],
                    allergies='None reported',
                    medical_conditions='None reported',
                    immunization_status='Complete',
                    nutritional_status='Normal',
                    health_remarks='Cleared for regular daycare participation.',
                    is_special_needs=False,
                )
                new_children_for_attendance.append((child.id, cdc.id, cdc.assigned_cdw_id))

        final_enrolled = Child.objects.filter(cdc=cdc, current_status='enrolled').count()
        cdc.current_enrollment = final_enrolled
        cdc.save(update_fields=['max_capacity', 'capacity_per_session', 'sessions_per_day', 'current_enrollment'])

        # Scale historical approved report enrollment totals proportionally so Predictive Analytics stays smooth
        if old_enrolled > 0 and final_enrolled > old_enrolled:
            ratio = final_enrolled / old_enrolled
            for rep in Report.objects.filter(cdc=cdc, status__in=['approved', 'submitted', 'under_review']):
                payload = dict(rep.payload or {})
                changed_payload = False
                for key in ('total_enrolled', 'enrolled_children', 'current_enrollment', 'enrollment_total', 'total_children'):
                    if key in payload and isinstance(payload[key], (int, float)) and payload[key] > 0:
                        payload[key] = max(1, int(round(payload[key] * ratio)))
                        changed_payload = True
                if changed_payload:
                    rep.payload = payload
                    rep.save(update_fields=['payload'])

        # Sync Barangay population metrics, EnrollmentData, and ChildrenGapAnalysis
        if brgy and current_ay:
            brgy_enrolled = Child.objects.filter(barangay=brgy, current_status='enrolled').count()
            metrics = BarangayPopulationMetrics.objects.filter(
                barangay=brgy, academic_year=current_ay
            ).order_by('-id').first()
            if metrics and (metrics.children_3_4 or 0) < brgy_enrolled + 4:
                bump = (brgy_enrolled + 6) - (metrics.children_3_4 or 0)
                metrics.children_3_4 = brgy_enrolled + 6
                metrics.children_3_5 = max(metrics.children_3_5 or 0, metrics.children_3_4 + 8)
                metrics.total_population = max(metrics.total_population or 0, (metrics.total_population or 0) + bump)
                metrics.save(update_fields=['children_3_4', 'children_3_5', 'total_population'])

            if brgy.population_children_3_4 < brgy_enrolled + 4:
                brgy.population_children_3_4 = brgy_enrolled + 6
                brgy.save(update_fields=['population_children_3_4'])

            enr_data = EnrollmentData.objects.filter(barangay=brgy, academic_year=current_ay).first()
            if enr_data:
                enr_data.enrolled_3_4 = brgy_enrolled
                enr_data.daycare_enrollment = brgy_enrolled
                enr_data.feeding_program_enrollment = brgy_enrolled
                enr_data.health_checkup_enrollment = brgy_enrolled
                enr_data.save(update_fields=[
                    'enrolled_3_4', 'daycare_enrollment',
                    'feeding_program_enrollment', 'health_checkup_enrollment',
                ])

            gap = ChildrenGapAnalysis.objects.filter(barangay=brgy, academic_year=current_ay).first()
            if gap:
                pop_3_4 = (metrics.children_3_4 if metrics and metrics.children_3_4 else brgy.population_children_3_4) or 0
                gap.population_children_3_4 = pop_3_4
                gap.public_cdc_enrollment_children_3_4 = brgy_enrolled
                gap.enrolled_children_total = brgy_enrolled
                gap.public_cdc_gap_children_3_4 = max(0, pop_3_4 - brgy_enrolled)
                gap.gap_3_4 = max(0, pop_3_4 - brgy_enrolled)
                gap.cdc_capacity_per_session = new_cap
                gap.sessions_needed_for_enrolled = ceil(brgy_enrolled / new_cap) if brgy_enrolled else 0
                gap.cdc_has_service_gap = brgy_enrolled > new_cap
                gap.save(update_fields=[
                    'population_children_3_4', 'public_cdc_enrollment_children_3_4',
                    'enrolled_children_total', 'public_cdc_gap_children_3_4', 'gap_3_4',
                    'cdc_capacity_per_session', 'sessions_needed_for_enrolled', 'cdc_has_service_gap',
                ])

    # Seed recent 10 school days of attendance for newly added enrolled children
    if new_children_for_attendance:
        att_rows = []
        for day_idx, day in enumerate(school_days):
            for child_id, cdc_id, cdw_id in new_children_for_attendance:
                bucket = (child_id * 17 + day_idx * 13) % 25
                st = 'absent' if bucket == 0 else 'excused' if bucket == 1 else 'present'
                rem = 'Unexcused absence — CDW to follow up' if st == 'absent' else ('Mild fever (parent informed)' if st == 'excused' else '')
                att_rows.append(
                    ChildAttendance(
                        child_id=child_id,
                        cdc_id=cdc_id,
                        date=day,
                        status=st,
                        remarks=rem,
                        recorded_by_id=cdw_id,
                    )
                )
        ChildAttendance.objects.bulk_create(att_rows, batch_size=1000, ignore_conflicts=True)


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0072_complete_all_remaining_fields'),
    ]

    operations = [
        migrations.RunPython(apply_realistic_capacity_and_sync, migrations.RunPython.noop),
    ]
