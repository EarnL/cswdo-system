"""Idempotent command to enrich archived historical population, basis history, and past-year records."""
from datetime import date, datetime
from zoneinfo import ZoneInfo

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from core import models as m
from core.services.population_analytics_service import PopulationAnalyticsService
from core.services.population_basis_service import capture_basis

MANILA_TZ = ZoneInfo('Asia/Manila')

FIRST_NAMES_F = [
    'Althea', 'Bianca', 'Chloe', 'Danica', 'Elaine', 'Faye', 'Grace', 'Hannah',
    'Isabel', 'Jasmine', 'Kyla', 'Lian', 'Mikaela', 'Nicole', 'Olivia', 'Paula',
]
FIRST_NAMES_M = [
    'Adrian', 'Bryce', 'Caleb', 'Daniel', 'Ethan', 'Francis', 'Gabriel', 'Ivan',
    'Jacob', 'Kevin', 'Liam', 'Marco', 'Nathan', 'Owen', 'Paolo', 'Rafael',
]
LAST_NAMES = [
    'Aguilar', 'Bautista', 'Castillo', 'De Guzman', 'Espiritu', 'Flores', 'Garcia',
    'Hernandez', 'Ignacio', 'Javier', 'Ledesma', 'Mendoza', 'Navarro', 'Ocampo',
    'Panganiban', 'Quintero', 'Ramos', 'Santos', 'Torres', 'Villanueva',
]


def _make_dt(year, month, day, hour=9, minute=0):
    return timezone.make_aware(datetime(year, month, day, hour, minute), MANILA_TZ)


class Command(BaseCommand):
    help = 'Enrich archived past-year population analytics, audit history, CDW dataset history, and small past-year child/report records without altering current academic year data.'

    def handle(self, *args, **options):
        active_year = m.AcademicYear.get_current()
        past_years = list(
            m.AcademicYear.objects.filter(start_year__lt=active_year.start_year).order_by('start_year')
        )
        if not past_years:
            self.stdout.write(self.style.WARNING('No past academic years found. Nothing to enrich.'))
            return

        admin_user = m.User.objects.filter(role='admin', is_active=True).order_by('id').first()
        staff_user = m.User.objects.filter(role='staff', is_active=True).order_by('id').first()
        cho_user = m.User.objects.filter(role='cho', is_active=True).order_by('id').first()
        planning_user = m.User.objects.filter(role__in=['planning', 'city_planning'], is_active=True).order_by('id').first()

        barangays = list(m.Barangay.objects.order_by('name'))
        current_sub = m.PopulationDataSubmission.objects.filter(
            academic_year=active_year, status='current_basis'
        ).order_by('-id').first()

        archived_subs_by_year = {}

        with transaction.atomic():
            # 1. Enrich each past academic year's archived PopulationDataSubmission + full analytics + audit trail + gaps + snapshot
            for yr_idx, past_year in enumerate(past_years):
                sub = m.PopulationDataSubmission.objects.filter(
                    academic_year=past_year, status='archived'
                ).order_by('-id').first()
                if not sub:
                    continue
                archived_subs_by_year[past_year.start_year] = sub

                full_rows = []
                row_counter = 0
                for b_idx, brgy in enumerate(barangays):
                    metric = m.BarangayPopulationMetrics.objects.filter(
                        barangay=brgy, academic_year=past_year
                    ).first()
                    c_3_4 = metric.children_3_4 if (metric and metric.children_3_4 is not None) else max(8, 12 - (2 - yr_idx))
                    c_0_2 = max(3, round(c_3_4 * 0.35))
                    c_5 = max(2, round(c_3_4 * 0.25))
                    c_6_9 = max(2, round(c_3_4 * 0.30))

                    age_plan = (
                        [3] * (c_3_4 // 2)
                        + [4] * (c_3_4 - (c_3_4 // 2))
                        + [1] * (c_0_2 // 2)
                        + [2] * (c_0_2 - (c_0_2 // 2))
                        + [5] * c_5
                        + [7] * c_6_9
                    )

                    male_cnt = 0
                    female_cnt = 0
                    for k, age_val in enumerate(age_plan):
                        row_counter += 1
                        is_female = (k + b_idx) % 2 == 0
                        sex = 'Female' if is_female else 'Male'
                        if is_female:
                            female_cnt += 1
                        else:
                            male_cnt += 1
                        fn = FIRST_NAMES_F[(row_counter + k) % len(FIRST_NAMES_F)] if is_female else FIRST_NAMES_M[(row_counter + k) % len(FIRST_NAMES_M)]
                        ln = LAST_NAMES[(b_idx * 3 + k) % len(LAST_NAMES)]
                        birth_year = past_year.start_year - age_val
                        dob = date(birth_year, ((k % 11) + 1), min(28, (k % 25) + 1))
                        full_rows.append({
                            'child_full_name': f'{fn} {ln}',
                            'date_of_birth': dob.isoformat(),
                            'age': age_val,
                            'sex': sex,
                            'gender': sex,
                            'barangay': brgy.name,
                            'guardian_name': f'Maria {ln}' if is_female else f'Roberto {ln}',
                            'income_level': 'low' if (k % 5 == 0) else 'middle',
                            'single_parent': (k % 9 == 0),
                            'disability': (k % 17 == 0),
                        })

                    total_b = len(age_plan)
                    m.BarangayPopulationMetrics.objects.update_or_create(
                        barangay=brgy,
                        academic_year=past_year,
                        defaults={
                            'source_submission': sub,
                            'total_population': total_b,
                            'children_0_2': c_0_2,
                            'children_3_4': c_3_4,
                            'children_3_5': c_3_4 + c_5,
                            'children_6_12': c_6_9,
                            'adolescents_13_17': 0,
                            'male_population': male_cnt,
                            'female_population': female_cnt,
                            'data_quality_score': 98.5,
                        },
                    )

                sub.data_payload = {'rows': full_rows}
                sub.total_population = len(full_rows)
                sub.total_records = len(full_rows)
                sub.data_sources = len(barangays)
                sub.save(update_fields=['data_payload', 'total_population', 'total_records', 'data_sources'])

                # Run the real PopulationAnalyticsService so barangay_breakdown & analysis_results are 100% structured
                ok = PopulationAnalyticsService.perform_analysis(sub.id)
                if not ok:
                    raise RuntimeError(f'PopulationAnalyticsService.perform_analysis failed for submission {sub.id}')

                # Ensure audit history notes exist for this archived file
                if not m.PopulationDataHistory.objects.filter(submission=sub).exists():
                    m.PopulationDataHistory.objects.create(
                        submission=sub,
                        action='submitted',
                        status='submitted',
                        message=f'CHO uploaded validated census dataset for Academic Year {past_year.name}.',
                        acted_by=cho_user,
                        current_location='City Planning',
                        created_at=_make_dt(past_year.start_year, 8, 20),
                    )
                    m.PopulationDataHistory.objects.create(
                        submission=sub,
                        action='sent_to_cswdo',
                        status='sent_to_cswdo',
                        message='City Planning verified barangay counts and forwarded dataset to CSWDO.',
                        acted_by=planning_user,
                        current_location='CSWDO',
                        created_at=_make_dt(past_year.start_year, 9, 5),
                    )
                    m.PopulationDataHistory.objects.create(
                        submission=sub,
                        action='accepted_by_cswdo',
                        status='current_basis',
                        message=f'CSWDO Admin approved and applied the {past_year.name} population basis.',
                        acted_by=admin_user,
                        current_location='System Current Basis',
                        created_at=_make_dt(past_year.start_year, 9, 15),
                    )
                    m.PopulationDataHistory.objects.create(
                        submission=sub,
                        action='marked_outdated',
                        status='archived',
                        message=f'Archived upon transition to Academic Year {past_year.end_year}-{past_year.end_year + 1}. Preserved in History for audit and forecasting.',
                        acted_by=admin_user,
                        current_location='History',
                        created_at=_make_dt(past_year.end_year, 6, 1),
                    )

                # Create historical EnrollmentData & ChildrenGapAnalysis for past-year Map/Gap views
                for brgy in barangays:
                    metric = m.BarangayPopulationMetrics.objects.filter(barangay=brgy, academic_year=past_year).first()
                    if not metric:
                        continue
                    cdc = m.CDC.objects.filter(barangay=brgy).first()
                    hist_report = m.Report.objects.filter(
                        cdc=cdc, academic_year=past_year, status='approved'
                    ).first() if cdc else None
                    if hist_report and isinstance(hist_report.payload, dict):
                        enrolled_3_4 = int((hist_report.payload.get('formData') or {}).get('totalChildren') or 0)
                    else:
                        enrolled_3_4 = max(2, min(metric.children_3_4 or 0, round((metric.children_3_4 or 0) * (0.45 + 0.05 * yr_idx))))
                    enrolled_3_4 = min(enrolled_3_4, metric.children_3_4 or 0)

                    enroll_obj, _ = m.EnrollmentData.objects.update_or_create(
                        barangay=brgy,
                        academic_year=past_year,
                        defaults={
                            'enrolled_0_2': 0,
                            'enrolled_3_4': enrolled_3_4,
                            'enrolled_6_12': 0,
                            'daycare_enrollment': enrolled_3_4,
                            'preschool_enrollment': enrolled_3_4,
                        },
                    )
                    gap_3_4 = max(0, (metric.children_3_4 or 0) - enrolled_3_4)
                    cap_per_session = (cdc.capacity_per_session if cdc and cdc.capacity_per_session else 30)
                    sessions_needed = -(-enrolled_3_4 // cap_per_session) if enrolled_3_4 else 0
                    eff_cap = (cdc.effective_capacity if cdc and cdc.effective_capacity else cap_per_session)
                    m.ChildrenGapAnalysis.objects.update_or_create(
                        barangay=brgy,
                        academic_year=past_year,
                        defaults={
                            'population_metrics': metric,
                            'enrollment_data': enroll_obj,
                            'gap_0_2': metric.children_0_2 or 0,
                            'gap_3_4': gap_3_4,
                            'gap_6_12': metric.children_6_12 or 0,
                            'gap_daycare': gap_3_4,
                            'gap_preschool': gap_3_4,
                            'population_children_3_4': metric.children_3_4 or 0,
                            'public_cdc_enrollment_children_3_4': enrolled_3_4,
                            'public_cdc_gap_children_3_4': gap_3_4,
                            'enrolled_children_total': enrolled_3_4,
                            'cdc_capacity_per_session': cap_per_session,
                            'sessions_needed_for_enrolled': sessions_needed,
                            'cdc_has_service_gap': enrolled_3_4 > eff_cap,
                            'calculation_method': 'automated',
                        },
                    )

                # Capture immutable snapshot for this archived submission
                m.PopulationBasisSnapshot.objects.filter(submission=sub).delete()
                capture_basis(sub)

            # Ensure current basis also has a snapshot
            if current_sub:
                capture_basis(current_sub)

            # 2. Populate CDW Dataset History (CDCBasisHistory) for all CDCs so "Previous Dataset" & "View Dataset History" are populated
            sorted_past = [archived_subs_by_year[y] for y in sorted(archived_subs_by_year.keys())]
            prev_years_subs = sorted_past[-2:] if len(sorted_past) >= 2 else sorted_past
            history_created = 0

            for cdc in m.CDC.objects.select_related('barangay', 'assigned_cdw').order_by('id'):
                actor = cdc.assigned_cdw or admin_user
                prev_sub = None
                for past_sub in prev_years_subs:
                    metric = m.BarangayPopulationMetrics.objects.filter(
                        barangay=cdc.barangay, academic_year=past_sub.academic_year
                    ).first()
                    pop_val = metric.children_3_4 if metric else 0
                    _, created = m.CDCBasisHistory.objects.get_or_create(
                        cdc=cdc,
                        submission=past_sub,
                        defaults={
                            'previous_submission': prev_sub,
                            'applied_by': actor,
                            'summary': {
                                'added': pop_val,
                                'needs_review': 0,
                                'enrolled': max(2, pop_val // 2),
                                'new_year': True,
                            },
                        },
                    )
                    if created:
                        history_created += 1
                    prev_sub = past_sub

                if current_sub:
                    # Link current basis history to the most recent past archived submission
                    existing_curr = m.CDCBasisHistory.objects.filter(cdc=cdc, submission=current_sub).first()
                    if existing_curr:
                        if prev_sub and not existing_curr.previous_submission_id:
                            existing_curr.previous_submission = prev_sub
                            existing_curr.save(update_fields=['previous_submission'])
                    else:
                        metric = m.BarangayPopulationMetrics.objects.filter(
                            barangay=cdc.barangay, academic_year=active_year
                        ).first()
                        pop_val = metric.children_3_4 if metric else 0
                        m.CDCBasisHistory.objects.create(
                            cdc=cdc,
                            submission=current_sub,
                            previous_submission=prev_sub,
                            applied_by=actor,
                            summary={
                                'added': pop_val,
                                'needs_review': 0,
                                'enrolled': cdc.current_enrollment,
                                'new_year': True,
                            },
                        )
                        history_created += 1

            # 3. Add a small, realistic set of 2025-2026 Child profiles (3 continuing + 2 graduated per CDC) if none exist
            last_past_year = past_years[-1]
            last_past_sub = archived_subs_by_year.get(last_past_year.start_year)
            past_children_created = 0
            past_reports_created = 0

            if last_past_sub and not m.Child.objects.filter(academic_year=last_past_year).exists():
                for c_idx, cdc in enumerate(m.CDC.objects.select_related('barangay', 'assigned_cdw').order_by('id')):
                    if not cdc.barangay_id:
                        continue
                    current_kids = list(
                        m.Child.objects.filter(
                            cdc=cdc, academic_year=active_year, current_status='enrolled'
                        ).order_by('id')[:3]
                    )
                    for k_idx, curr_kid in enumerate(current_kids):
                        prev_age = max(3, (curr_kid.age or 4) - 1)
                        past_kid = m.Child.objects.create(
                            person_id=curr_kid.person_id,
                            cdc=cdc,
                            barangay=cdc.barangay,
                            academic_year=last_past_year,
                            population_source_submission=last_past_sub,
                            student_id=f'CSWDO-{last_past_year.start_year}-{cdc.id:02d}{k_idx + 1:02d}',
                            name=curr_kid.name,
                            first_name=curr_kid.first_name,
                            middle_name=curr_kid.middle_name,
                            last_name=curr_kid.last_name,
                            sex=curr_kid.sex,
                            date_of_birth=curr_kid.date_of_birth,
                            age=prev_age,
                            complete_address=curr_kid.complete_address or f'{cdc.barangay.name}, Lucena City',
                            enrollment_date=date(last_past_year.start_year, 6, 15 + k_idx),
                            current_status='enrolled',
                            guardian_name=curr_kid.guardian_name or f'Guardian of {curr_kid.name}',
                            contact_number=curr_kid.contact_number or '09171234567',
                        )
                        m.PopulationMembership.objects.get_or_create(submission=last_past_sub, child=past_kid)
                        past_children_created += 1

                    # 2 graduated children who completed daycare in 2025-2026
                    for g_idx in range(2):
                        is_f = (c_idx + g_idx) % 2 == 0
                        fn = FIRST_NAMES_F[(c_idx * 2 + g_idx) % len(FIRST_NAMES_F)] if is_f else FIRST_NAMES_M[(c_idx * 2 + g_idx) % len(FIRST_NAMES_M)]
                        ln = LAST_NAMES[(c_idx + g_idx + 5) % len(LAST_NAMES)]
                        grad_kid = m.Child.objects.create(
                            cdc=cdc,
                            barangay=cdc.barangay,
                            academic_year=last_past_year,
                            population_source_submission=last_past_sub,
                            student_id=f'CSWDO-{last_past_year.start_year}-{cdc.id:02d}9{g_idx + 1}',
                            name=f'{fn} {ln}',
                            first_name=fn,
                            last_name=ln,
                            sex='female' if is_f else 'male',
                            date_of_birth=date(last_past_year.start_year - 4, 3 + g_idx, 10 + (c_idx % 15)),
                            age=4,
                            complete_address=f'Purok {g_idx + 1}, {cdc.barangay.name}, Lucena City',
                            enrollment_date=date(last_past_year.start_year, 6, 18),
                            current_status='graduated',
                            guardian_name=f'Elena {ln}' if is_f else f'Jose {ln}',
                            contact_number=f'0918{(c_idx * 100 + g_idx + 1234):07d}'[:11],
                        )
                        m.PopulationMembership.objects.get_or_create(submission=last_past_sub, child=grad_kid)
                        past_children_created += 1

                # Add small set of approved 2025-2026 annual CDC reports for top 10 centers
                for cdc in m.CDC.objects.filter(assigned_cdw__isnull=False).order_by('id')[:10]:
                    if not m.Report.objects.filter(cdc=cdc, academic_year=last_past_year, report_type='cdc_annual_report').exists():
                        m.Report.objects.create(
                            cdc=cdc,
                            academic_year=last_past_year,
                            submitted_by=cdc.assigned_cdw,
                            report_type='cdc_annual_report',
                            title=f'{cdc.name} — Annual Accomplishment Report ({last_past_year.name})',
                            period_type='annual',
                            month=12,
                            quarter=4,
                            year=last_past_year.start_year,
                            status='approved',
                            is_complete=True,
                            is_on_time=True,
                            staff_reviewed_by=staff_user,
                            admin_reviewed_by=admin_user,
                            summary=f'Completed annual daycare summary for Academic Year {last_past_year.name}.',
                            payload={
                                'daycare_age_range': [3, 4],
                                'period': {'label': f'Annual {last_past_year.name}'},
                                'formData': {'totalChildren': 5, 'graduatedChildren': 2},
                            },
                        )
                        past_reports_created += 1

        self.stdout.write(self.style.SUCCESS(
            f'Historical enrichment complete: '
            f'{len(archived_subs_by_year)} archived population bases analyzed, '
            f'{history_created} CDW basis history rows added, '
            f'{past_children_created} past-year child profiles added, '
            f'{past_reports_created} past-year annual reports added.'
        ))
