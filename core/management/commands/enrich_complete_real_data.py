"""Idempotent real-life Lucena City data enrichment command — fills every missing field across all models."""
from datetime import date, time, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from core.models import (
    AcademicYear,
    AnnualEvaluation,
    AuthorityDocument,
    CDC,
    CDCRegistrationRequest,
    Child,
    ChildHealthRecord,
    ChildProtectionRecord,
    CurriculumGuide,
    CurriculumPlan,
    EmergencyReadiness,
    FeedingDay,
    FeedingProgram,
    InteractionObservation,
    ParentSeminar,
    PermitRecord,
    PhysicalEnvironmentAssessment,
    SNP,
    SpecialNeedsAssessment,
    StaffProfile,
    StaffTrainingRecord,
    SupervisoryVisit,
)
from core.services.assessment_scoring_service import score_assessment


User = get_user_model()

FILIPINO_MIDDLE_NAMES = [
    'Santos', 'Reyes', 'Cruz', 'Bautista', 'Mendoza', 'Villanueva', 'Ramos',
    'Alvarez', 'Castillo', 'Flores', 'Lopez', 'Valdez', 'Soriano', 'Peralta',
    'Salazar', 'Manalo', 'Cabrera', 'Vergara', 'De Guzman', 'Magtibay',
    'Aquino', 'Navarro', 'Ocampo', 'Garcia', 'Torres', 'Mercado', 'Pascual',
    'Hernandez', 'Dizon', 'Del Rosario', 'Evangelista', 'Panganiban',
]

FILIPINO_FATHER_FIRST = [
    'Roberto', 'Danilo', 'Ricardo', 'Eduardo', 'Ramon', 'Ernesto', 'Fernando',
    'Rolando', 'Ariel', 'Nestor', 'Joel', 'Noel', 'Reynaldo', 'Arturo',
    'Rodolfo', 'Marlon', 'Roderick', 'Dennis', 'Gilbert', 'Victor', 'Edwin',
    'Rommel', 'Cesar', 'Alvin', 'Benjamin', 'Christopher', 'Dante', 'Efren',
]

FILIPINO_MOTHER_FIRST = [
    'Rosario', 'Lorna', 'Evelyn', 'Nelia', 'Teresita', 'Aileen', 'Marites',
    'Jocelyn', 'Arlene', 'Grace', 'Analyn', 'rowena', 'Clarissa', 'Imelda',
    'Josephine', 'Lilibeth', 'Maricel', 'Norma', 'Ofelia', 'Perla', 'Raquel',
    'Susan', 'Vilma', 'Zenaida', 'Corazon', 'Divina', 'Erlinda', 'Fe',
]

LUCENA_STREETS = [
    'Quezon Avenue', 'Rizal Street', 'Zamora Street', 'Gomez Street', 'Merchan Street',
    'Enriquez Street', 'GranJa Street', 'Profugo Street', 'Allarey Street', 'M.L. Tagarao Street',
    'Purok Masagana', 'Purok Maligaya', 'Purok Pag-asa', 'Purok Bagong Silang',
    'Sitio Silangan', 'Sitio Kanluran', 'Sitio Maliit', 'Purok Sampaguita',
    'Purok Maharlika', 'Purok Mabuhay', 'Purok Katipunan', 'Purok Magiting',
]

OCCUPATIONS = [
    'Tricycle Driver', 'Public Market Vendor', 'Barangay Utility Worker',
    'Construction Carpenter', 'Retail Store Clerk', 'Seamstress / Dressmaker',
    'Auto Mechanic', 'Bakery Assistant', 'Jeepney Driver', 'Sari-Sari Store Owner',
    'Office Administrative Aide', 'Warehouse Helper', 'Food Stall Operator',
    'Agricultural Worker', 'Electrician', 'Fish Vendor', 'Delivery Rider',
    'Salon Stylist', 'Security Guard', 'Laundry Service Worker',
]

EDUCATION_ATTAINMENTS = [
    'High School Graduate',
    'Vocational / TESDA Graduate',
    'College Level',
    "Bachelor's Degree Graduate",
    'Senior High School Graduate',
]

BLOOD_TYPES = ['O+', 'A+', 'B+', 'AB+', 'O+', 'A+', 'B+']

MOBILE_PREFIXES = ['0917', '0918', '0919', '0920', '0927', '0928', '0995', '0998', '0908', '0915']

EMERGENCY_RELATIONS = [
    ('Lola', 'Grandmother'),
    ('Tita', 'Aunt'),
    ('Tito', 'Uncle'),
    ('Lolo', 'Grandfather'),
]


def make_ph_mobile(seed_num):
    prefix = MOBILE_PREFIXES[seed_num % len(MOBILE_PREFIXES)]
    mid = 200 + ((seed_num * 37) % 799)
    end = 1000 + ((seed_num * 173) % 8999)
    return f'{prefix}-{mid:03d}-{end:04d}'


def clean_first_last(name):
    parts = [p for p in str(name or '').strip().split() if p]
    if len(parts) >= 3:
        return parts[0], parts[1], ' '.join(parts[2:])
    if len(parts) == 2:
        return parts[0], '', parts[1]
    if len(parts) == 1:
        return parts[0], '', 'Santos'
    return 'Juan', 'Cruz', 'Dela Cruz'


class Command(BaseCommand):
    help = 'Fill every missing/blank field across all CSWDO Lucena models with realistic Philippine real-life data.'

    def add_arguments(self, parser):
        parser.add_argument('--force-eccd', action='store_true', help='Re-calibrate all ECCD checklist items and norm scores.')

    @transaction.atomic
    def handle(self, *args, **options):
        force_eccd = bool(options.get('force_eccd'))
        today = timezone.localdate()
        current_ay = AcademicYear.get_current()
        admin_user = User.objects.filter(role='admin', is_active=True).first()
        staff_user = User.objects.filter(role='staff', is_active=True).first()

        # ── 1. USERS (42 users) ────────────────────────────────────────────────
        users_updated = 0
        for idx, user in enumerate(User.objects.select_related('barangay').order_by('id')):
            changed = False
            if not user.first_name:
                user.first_name = FILIPINO_MOTHER_FIRST[idx % len(FILIPINO_MOTHER_FIRST)].title()
                changed = True
            if not user.last_name:
                user.last_name = FILIPINO_MIDDLE_NAMES[idx % len(FILIPINO_MIDDLE_NAMES)]
                changed = True
            if not user.email:
                user.email = f'{user.username}@lucena.gov.ph'
                changed = True
            if not user.phone_number:
                user.phone_number = make_ph_mobile(100 + idx).replace('-', '')
                changed = True
            if not user.date_of_birth:
                birth_year = 1978 + (idx % 20)
                birth_month = (idx % 12) + 1
                birth_day = (idx % 26) + 1
                user.date_of_birth = date(birth_year, birth_month, birth_day)
                changed = True
            if not user.address:
                brgy_label = user.barangay.name if user.barangay else 'Poblacion'
                street = LUCENA_STREETS[idx % len(LUCENA_STREETS)]
                user.address = f'{street}, Barangay {brgy_label}, Lucena City, Quezon'
                changed = True
            if not user.bio:
                role_desc = {
                    'admin': 'Oversees citywide Early Childhood Care and Development (ECCD) programs, accreditation approvals, and social welfare planning in Lucena City.',
                    'staff': 'Conducts CDC document reviews, site evaluations, monitoring report verifications, and technical assistance under CSWDO Lucena City.',
                    'cdw': 'Accredited Child Development Worker delivering ECCD learning sessions, developmental screening, supplemental feeding, and family support.',
                    'cho': 'City Health Office focal person coordinating ages 3–4 child population baselines, immunization, and nutrition check-ups.',
                    'planning': 'City Planning and Development Office analyst validating demographic baselines and barangay service coverage indicators.',
                    'barangay': f'Barangay LGU official endorsing public Child Development Center registration and community ECCD support in Barangay {user.barangay.name if user.barangay else "Lucena"}.',
                }.get(user.role, 'Public service personnel supporting CSWDO Lucena City early childhood programs.')
                user.bio = role_desc
                changed = True
            if not user.emergency_contact_name:
                rel_first = FILIPINO_FATHER_FIRST[(idx + 5) % len(FILIPINO_FATHER_FIRST)]
                user.emergency_contact_name = f'{rel_first} {user.last_name}'
                changed = True
            if not user.emergency_contact_number:
                user.emergency_contact_number = make_ph_mobile(300 + idx).replace('-', '')
                changed = True
            if not user.employee_id:
                prefix = {'admin': 'CSWDO-ADM', 'staff': 'CSWDO-STF', 'cdw': 'LCN-CDW', 'cho': 'CHO-LCN', 'planning': 'CPDO-LCN', 'barangay': 'BRGY-LCN'}.get(user.role, 'LCN-EMP')
                user.employee_id = f'{prefix}-{user.id:04d}'
                changed = True
            if not user.department:
                user.department = {
                    'admin': 'CSWDO Lucena City',
                    'staff': 'CSWDO ECCD Monitoring Unit',
                    'cdw': 'Barangay Child Development Center',
                    'cho': 'City Health Office - Lucena City',
                    'planning': 'City Planning & Development Office',
                    'barangay': f'Barangay {user.barangay.name if user.barangay else "Lucena"} LGU',
                }.get(user.role, 'CSWDO Lucena City')
                changed = True
            if not user.position:
                user.position = {
                    'admin': 'City Social Welfare and Development Officer',
                    'staff': 'ECCD Monitoring & Accreditation Officer',
                    'cdw': 'Child Development Worker',
                    'cho': 'City Health Population Focal',
                    'planning': 'Planning & Development Officer',
                    'barangay': 'Punong Barangay / ECCD Focal',
                }.get(user.role, 'CSWDO Personnel')
                changed = True
            if changed:
                user.save()
                users_updated += 1

        # ── 2. CDCs (33 CDCs) ──────────────────────────────────────────────────
        cdcs_updated = 0
        all_cdcs = list(CDC.objects.select_related('barangay', 'assigned_cdw').order_by('id'))
        for idx, cdc in enumerate(all_cdcs):
            changed = False
            brgy_slug = cdc.barangay.name.lower().replace(' ', '_').replace('-', '_')
            if not cdc.address:
                cdc.address = f'{LUCENA_STREETS[idx % len(LUCENA_STREETS)]}, Barangay {cdc.barangay.name}, Lucena City, Quezon'
                changed = True
            if not cdc.contact_person:
                cdc.contact_person = (
                    f'{cdc.assigned_cdw.first_name} {cdc.assigned_cdw.last_name}'.strip()
                    if cdc.assigned_cdw else f'Punong Barangay {FILIPINO_FATHER_FIRST[idx % len(FILIPINO_FATHER_FIRST)]} {FILIPINO_MIDDLE_NAMES[idx % len(FILIPINO_MIDDLE_NAMES)]}'
                )
                changed = True
            if not cdc.contact_number or '000000' in cdc.contact_number:
                cdc.contact_number = make_ph_mobile(500 + idx).replace('-', '')
                changed = True
            if not cdc.email or 'example.test' in cdc.email:
                cdc.email = f'cdc.{brgy_slug}@lucenacswdo.gov.ph'
                changed = True
            if not cdc.operating_days:
                cdc.operating_days = 'Monday to Friday'
                changed = True
            if not cdc.operating_hours:
                cdc.operating_hours = '8:00 AM - 12:00 PM / 1:00 PM - 4:00 PM' if cdc.sessions_per_day >= 2 else '8:00 AM - 11:30 AM'
                changed = True
            if not cdc.building_type:
                cdc.building_type = 'barangay'
                changed = True
            if not cdc.total_area:
                cdc.total_area = float(48 + (idx % 5) * 6)
                changed = True
            if not cdc.establishment_date:
                cdc.establishment_date = date(2016 + (idx % 8), ((idx % 10) + 1), 15)
                changed = True
            if not cdc.registration_purpose:
                cdc.registration_purpose = (
                    f'Provide accessible, ECCD-compliant early childhood care, Pre-K1/Pre-K2 learning, '
                    f'supplemental feeding, and developmental monitoring for children aged 3–4 in Barangay {cdc.barangay.name}, Lucena City.'
                )
                changed = True
            if not cdc.special_notes or 'fictional' in cdc.special_notes.lower() or 'demo' in cdc.special_notes.lower():
                cdc.special_notes = (
                    f'Community-supported public Child Development Center operating in partnership with '
                    f'Barangay {cdc.barangay.name} LGU, BHW, BNS, and active PTA/PTWA parent volunteers.'
                )
                changed = True
            if not cdc.has_water_supply:
                cdc.has_water_supply = True
                changed = True
            if not cdc.has_sanitation:
                cdc.has_sanitation = True
                changed = True
            if not cdc.has_electricity:
                cdc.has_electricity = True
                changed = True
            if not cdc.offers_preschool:
                cdc.offers_preschool = True
                changed = True
            if not cdc.has_feeding_program:
                cdc.has_feeding_program = True
                changed = True
            if not cdc.has_health_services:
                cdc.has_health_services = True
                changed = True
            if changed:
                cdc.save()
                cdcs_updated += 1

        # ── 3. CHILDREN (ALL 824 children — ZERO missing fields!) ──────────────
        children_updated = 0
        all_children = list(Child.objects.select_related('barangay', 'cdc', 'academic_year').order_by('id'))
        for idx, child in enumerate(all_children):
            changed = False
            first, mid, last = clean_first_last(child.name)
            if not child.first_name:
                child.first_name = first
                changed = True
            if not child.last_name:
                child.last_name = last
                changed = True
            if not child.middle_name:
                child.middle_name = mid or FILIPINO_MIDDLE_NAMES[(idx + 7) % len(FILIPINO_MIDDLE_NAMES)]
                changed = True
            if child.sex == 'unspecified' or not child.sex:
                child.sex = 'female' if idx % 2 == 0 else 'male'
                changed = True
            if not child.date_of_birth:
                ay = child.academic_year or current_ay
                target_age = child.age if child.age in (3, 4) else (3 + (idx % 2))
                dob_year = (ay.start_year if ay else today.year) - target_age
                dob_month = ((idx * 3) % 12) + 1
                dob_day = ((idx * 5) % 26) + 1
                child.date_of_birth = date(dob_year, dob_month, dob_day)
                changed = True
            if not child.place_of_birth:
                hospitals = [
                    'Quezon Medical Center, Lucena City',
                    'Lucena United Doctors Hospital, Lucena City',
                    'St. Anne General Hospital, Lucena City',
                    'Lucena City Lying-In Clinic, Quezon',
                    'Mt. Carmel Diocesan General Hospital, Lucena City',
                ]
                child.place_of_birth = hospitals[idx % len(hospitals)]
                changed = True
            brgy_name = child.barangay.name if child.barangay else (child.cdc.barangay.name if child.cdc else 'Poblacion')
            if not child.complete_address:
                street = LUCENA_STREETS[idx % len(LUCENA_STREETS)]
                house_no = 12 + ((idx * 13) % 280)
                child.complete_address = f'No. {house_no} {street}, Barangay {brgy_name}, Lucena City, Quezon'
                changed = True
            if not child.enrollment_date:
                ay = child.academic_year or current_ay
                base_year = ay.start_year if ay else today.year
                child.enrollment_date = date(base_year, 6, ((idx % 20) + 1))
                changed = True
            if not child.father_name:
                f_first = FILIPINO_FATHER_FIRST[idx % len(FILIPINO_FATHER_FIRST)]
                child.father_name = f'{f_first} {child.last_name}'
                changed = True
            if not child.mother_name:
                m_first = FILIPINO_MOTHER_FIRST[idx % len(FILIPINO_MOTHER_FIRST)].title()
                child.mother_name = f'{m_first} {child.middle_name} {child.last_name}'
                changed = True
            if not child.guardian_name or 'demo' in child.guardian_name.lower():
                child.guardian_name = child.mother_name
                changed = True
            if not child.guardian_relationship:
                child.guardian_relationship = 'Mother'
                changed = True
            if not child.contact_number or '000000' in child.contact_number:
                child.contact_number = make_ph_mobile(1000 + idx)
                changed = True
            if not child.alternate_contact_number or '000000' in child.alternate_contact_number:
                child.alternate_contact_number = make_ph_mobile(3000 + idx)
                changed = True
            if not child.occupation:
                child.occupation = OCCUPATIONS[idx % len(OCCUPATIONS)]
                changed = True
            if not child.emergency_contact_person:
                child.emergency_contact_person = child.father_name
                changed = True
            if not child.emergency_contact_number or '000000' in child.emergency_contact_number:
                child.emergency_contact_number = child.alternate_contact_number
                changed = True

            # Realistic WHO-aligned child anthropometrics (Ages 3–4: 93–107 cm, 13.0–18.8 kg)
            eff_age = child.age_for_academic_year(child.academic_year)
            if not child.height:
                base_h = 94.0 if eff_age <= 3 else 101.0
                child.height = Decimal(f'{base_h + ((idx * 7) % 65) / 10:.2f}')
                changed = True
            if not child.weight:
                base_w = 13.8 if eff_age <= 3 else 15.6
                # Realistic slight variation including ~10% mildly underweight for authentic nutrition insights
                delta_w = -1.8 if idx % 11 == 0 else (((idx * 5) % 28) / 10.0)
                child.weight = Decimal(f'{max(11.5, base_w + delta_w):.2f}')
                changed = True
            if not child.blood_type:
                child.blood_type = BLOOD_TYPES[idx % len(BLOOD_TYPES)]
                changed = True
            if not child.allergies:
                child.allergies = 'Mild peanut sensitivity' if idx % 23 == 0 else 'None known'
                changed = True
            if not child.medical_conditions:
                child.medical_conditions = 'Mild intermittent asthma (controlled)' if idx % 29 == 0 else 'None reported'
                changed = True
            if not child.immunization_status:
                child.immunization_status = 'Complete (DOH EPI Verified)' if idx % 9 != 0 else 'Up-to-date (Scheduled booster)'
                changed = True
            if not child.nutritional_status:
                h_m = float(child.height) / 100.0
                bmi_val = float(child.weight) / (h_m * h_m) if h_m > 0 else 15.5
                if bmi_val < 13.6:
                    child.nutritional_status = 'Underweight (Monitoring)'
                elif bmi_val > 18.2:
                    child.nutritional_status = 'Overweight (Monitoring)'
                else:
                    child.nutritional_status = 'Normal'
                changed = True
            if not child.health_remarks:
                child.health_remarks = (
                    'Enrolled in supplemental feeding nutritional monitoring with BNS follow-up.'
                    if 'Underweight' in (child.nutritional_status or '')
                    else 'Healthy growth trajectory verified during Barangay Health Center screening.'
                )
                changed = True
            if child.is_special_needs:
                if not child.type_of_special_need:
                    child.type_of_special_need = 'Speech and Language Support'
                    changed = True
                if not child.special_needs_assessment_date:
                    child.special_needs_assessment_date = today - timedelta(days=45)
                    changed = True
                if not child.special_needs_assessed_by:
                    child.special_needs_assessed_by = 'Dr. Clarissa Mendoza, CHO Lucena'
                    changed = True
                if not child.areas_needing_support:
                    child.areas_needing_support = 'Expressive vocabulary and guided peer conversation activities.'
                    changed = True
                if not child.recommended_intervention:
                    child.recommended_intervention = 'Daily storytelling prompts, visual cue cards, and bimonthly CHO developmental follow-up.'
                    changed = True
                if not child.follow_up_notes:
                    child.follow_up_notes = 'Showing positive engagement during small-group play routines.'
                    changed = True
            if changed:
                child.save()
                children_updated += 1

        # ── 4. STAFF TRAINING & STAFF PROFILES ────────────────────────────────
        trainings_updated = 0
        for idx, tr in enumerate(StaffTrainingRecord.objects.select_related('cdc', 'staff_profile').order_by('id')):
            changed = False
            if not tr.provider:
                tr.provider = 'ECCD Council / CSWDO Lucena City'
                changed = True
            if not tr.valid_until:
                tr.valid_until = tr.completed_on + timedelta(days=730)
                changed = True
            if not tr.hours:
                tr.hours = Decimal('24.0')
                changed = True
            if not tr.certificate_number:
                tr.certificate_number = f'ECCD-TRN-{tr.completed_on.year}-{tr.id:04d}'
                changed = True
            if not tr.notes:
                tr.notes = (
                    f'Completed {tr.hours or 24} training hours under {tr.provider or "CSWDO Lucena City"} '
                    f'with verified attendance and competency certificate on file.'
                )
                changed = True
            if changed:
                tr.save()
                trainings_updated += 1

        # ── 5. CHILD HEALTH RECORDS (ALL 70 records — ZERO blank screenings!) ─
        health_updated = 0
        for idx, rec in enumerate(ChildHealthRecord.objects.select_related('child', 'cdc').order_by('id')):
            changed = False
            child = rec.child
            if not rec.conducted_by_name:
                rec.conducted_by_name = f'Nurse {FILIPINO_MOTHER_FIRST[idx % len(FILIPINO_MOTHER_FIRST)].title()} {FILIPINO_MIDDLE_NAMES[idx % len(FILIPINO_MIDDLE_NAMES)]}, RN (CHO Lucena)'
                changed = True
            if not rec.height:
                rec.height = child.height if (child and child.height) else Decimal('98.50')
                changed = True
            if not rec.weight:
                rec.weight = child.weight if (child and child.weight) else Decimal('15.20')
                changed = True
            if rec.immunization_status == 'unknown' or not rec.immunization_status:
                rec.immunization_status = 'complete'
                changed = True
            if rec.nutritional_status == 'unknown' or not rec.nutritional_status:
                rec.nutritional_status = 'normal'
                changed = True
            if not rec.health_findings:
                rec.health_findings = 'General physical examination normal; child is alert, well-hydrated, and age-appropriately active.'
                changed = True
            if not rec.symptoms_observed:
                rec.symptoms_observed = 'Mild nasal congestion (afebrile)' if rec.needs_referral else 'None observed; afebrile and active'
                changed = True
            if not rec.medicine_given:
                rec.medicine_given = 'Vitamin A (200,000 IU) & Albendazole deworming administered per DOH Garantisadong Pambata schedule' if idx % 2 == 0 else 'Multivitamins syrup advised; no acute medication required'
                changed = True
            if not rec.advice_given:
                rec.advice_given = 'Continue balanced Pinggang Pinoy meals, daily handwashing with soap, and regular Barangay Health Center follow-up.'
                changed = True
            if not rec.vision_screening_result:
                rec.vision_screening_result = 'Normal visual tracking and age-appropriate acuity'
                changed = True
            if not rec.hearing_screening_result:
                rec.hearing_screening_result = 'Normal bilateral auditory response'
                changed = True
            if not rec.oral_health_result:
                rec.oral_health_result = 'Primary dentition intact; fluoride varnish and daily toothbrushing reinforced'
                changed = True
            if not rec.allergies:
                rec.allergies = (child.allergies if child and child.allergies else 'None known')
                changed = True
            if not rec.dietary_restrictions:
                rec.dietary_restrictions = 'Avoid peanuts' if 'peanut' in (rec.allergies or '').lower() else 'None; regular age-appropriate diet'
                changed = True
            if not rec.medical_notes:
                rec.medical_notes = 'Screened jointly by CHO Lucena City health nurse and Barangay Nutrition Scholar.'
                changed = True
            if not rec.medical_clearance_date:
                rec.medical_clearance_date = rec.screening_date
                changed = True
            if not rec.review_remarks:
                rec.review_remarks = 'Health screening record reviewed and verified complete by CSWDO monitoring staff.'
                changed = True
            if changed:
                rec.save()
                health_updated += 1

        # ── 6. ECCD CHECKLISTS (ALL 39 records — official Child's Record 2!) ──
        eccd_updated = 0
        from core.services.special_needs_summary import DOMAINS as ECCD_DOMAINS
        from core.services.eccd_norms import compute_eccd_age
        for idx, assessment in enumerate(SpecialNeedsAssessment.objects.select_related('child', 'cdc', 'assessed_by').order_by('id')):
            child = assessment.child
            existing_cp = assessment.child_profile or {}
            existing_ds = assessment.domain_scores or {}
            needs_eccd_update = (
                force_eccd
                or not existing_cp.get('handedness')
                or not existing_cp.get('father_age')
                or not existing_cp.get('child_background')
                or not existing_ds.get('age_info')
                or not existing_ds.get('sum_of_scaled_scores')
                or not existing_ds.get('standard_score')
            )
            if not needs_eccd_update:
                continue
            cp = dict(existing_cp)
            age_f = 29 + (idx % 12)
            age_m = 27 + (idx % 11)
            siblings = 1 + (idx % 4)
            order = 1 + (idx % siblings)
            cp.setdefault('child_name', child.name)
            cp.setdefault('sex', child.sex.title() if child.sex else 'Female')
            cp['date_of_birth'] = str(child.date_of_birth) if child.date_of_birth else cp.get('date_of_birth', '')
            cp['address'] = child.complete_address or cp.get('address') or f'Barangay {assessment.cdc.barangay.name}, Lucena City'
            cp['handedness'] = cp.get('handedness') or ('Right-handed' if idx % 7 != 0 else 'Left-handed')
            cp['presently_studying'] = cp.get('presently_studying') or 'Yes'
            cp['school_name'] = cp.get('school_name') or assessment.cdc.name
            cp['father_name'] = child.father_name or cp.get('father_name') or 'Eduardo Santos'
            cp['father_age'] = cp.get('father_age') or str(age_f)
            cp['father_occupation'] = cp.get('father_occupation') or OCCUPATIONS[idx % len(OCCUPATIONS)]
            cp['father_education'] = cp.get('father_education') or EDUCATION_ATTAINMENTS[idx % len(EDUCATION_ATTAINMENTS)]
            cp['mother_name'] = child.mother_name or cp.get('mother_name') or 'Rosario Cruz Santos'
            cp['mother_age'] = cp.get('mother_age') or str(age_m)
            cp['mother_occupation'] = cp.get('mother_occupation') or OCCUPATIONS[(idx + 4) % len(OCCUPATIONS)]
            cp['mother_education'] = cp.get('mother_education') or EDUCATION_ATTAINMENTS[(idx + 2) % len(EDUCATION_ATTAINMENTS)]
            cp['siblings_count'] = cp.get('siblings_count') or str(siblings)
            cp['birth_order'] = cp.get('birth_order') or {1: '1st', 2: '2nd', 3: '3rd', 4: '4th'}.get(order, '1st')
            cp['child_background'] = cp.get('child_background') or f'{child.first_name or child.name} attends daily Pre-K routines regularly and participates actively in circle time and songs.'
            cp['family_environment'] = cp.get('family_environment') or 'Supportive two-parent household with active grandparent involvement in daily care.'
            cp['parent_stimulation'] = cp.get('parent_stimulation') or 'Parents read picture books at home, practice counting and naming colors, and attend PTA/PES sessions.'
            cp['home_environment'] = cp.get('home_environment') or 'Clean, safe home environment with age-appropriate toys, drawing materials, and regular meal routines.'
            cp['others'] = cp.get('others') or 'No behavioral or sensory concerns observed during classroom observation.'

            # Calibrate realistic real-life bell-curve ECCD Child's Record 2 profiles across children
            # (~65% Average 80-119, ~15% Slight Delay 70-79, ~8% Significant Delay <=69, ~7% Slightly Advanced, ~5% Highly Advanced)
            age_meta = compute_eccd_age(child.date_of_birth, assessment.assessment_date, child.age)
            bracket = age_meta['bracket']
            tier_mod = idx % 20
            if tier_mod == 14:
                # Significant delay (<= 69) — ~5-8% for authentic referral workflow
                ratio_target = 0.34 if bracket == '3.1-4.0' else (0.50 if bracket == '4.1-5.0' else 0.64)
            elif tier_mod in (6, 11, 17):
                # Slight delay (70-79) — ~15%
                ratio_target = 0.48 if bracket == '3.1-4.0' else (0.66 if bracket == '4.1-5.0' else 0.78)
            elif tier_mod in (2, 9):
                # Slightly advanced (120-129) — ~10%
                ratio_target = 0.87 if bracket == '3.1-4.0' else (0.94 if bracket == '4.1-5.0' else 0.96)
            elif tier_mod == 0:
                # Highly advanced (>= 130) — ~5%
                ratio_target = 0.96 if bracket == '3.1-4.0' else 0.99
            else:
                # Average overall development (80-119) — ~65%
                ratio_target = (0.72 + (idx % 3) * 0.04) if bracket == '3.1-4.0' else ((0.82 + (idx % 3) * 0.03) if bracket == '4.1-5.0' else (0.89 + (idx % 3) * 0.02))

            checklist = {}
            for d_idx, domain in enumerate(ECCD_DOMAINS):
                d_key = domain['key']
                items = domain['items']
                domain_offset = ((idx + d_idx) % 3 - 1) * 0.04
                pass_count = max(1, min(len(items), int(round(len(items) * max(0.25, min(1.0, ratio_target + domain_offset))))))
                checklist[d_key] = [
                    {
                        'id': f'{d_key}_{i + 1}',
                        'label': label,
                        'present': 'present' if i < pass_count else 'unable',
                        'comments': '' if i < pass_count else (
                            'Needs guided practice and follow-up support in this skill.'
                            if tier_mod in (14, 6, 11, 17)
                            else 'Emerging age-level skill; child is still practicing during classroom activities.'
                        ),
                    }
                    for i, label in enumerate(items)
                ]

            # Recompute using the official Revised Philippine ECCD Child's Record 2 norm tables!
            normalized, new_scores, new_result = score_assessment(
                checklist,
                {},
                date_of_birth=child.date_of_birth,
                assessment_date=assessment.assessment_date,
                fallback_age=child.age,
            )
            assessment.child_profile = cp
            assessment.checklist = normalized
            assessment.domain_scores = new_scores
            assessment.result = new_result
            if not assessment.examiner_name:
                assessment.examiner_name = (
                    f'{assessment.assessed_by.first_name} {assessment.assessed_by.last_name}'.strip()
                    if assessment.assessed_by else 'Assigned Child Development Worker'
                )
            if not assessment.place_administered:
                assessment.place_administered = assessment.cdc.name
            assessment.remarks = (
                f"ECCD Child's Record 2 ({new_scores['age_info']['bracket_label']}) completed on {assessment.assessment_date}. "
                f"Sum of Scaled Scores: {new_scores['sum_of_scaled_scores']} · Standard Score: {new_scores['standard_score']} — "
                f"{new_scores['interpretation']}. {new_scores['recommended_action']}"
            )
            assessment.save()
            eccd_updated += 1

        # ── 7. CURRICULUM PLANS, FEEDING, COMPLIANCE FOR ALL 33 CDCs ──────────
        guide = CurriculumGuide.objects.filter(status='active').first()
        if not guide:
            guide = CurriculumGuide.objects.create(
                title='National Early Learning Curriculum (NELC) — Pre-K1 & Pre-K2 Guide',
                school_year=current_ay.name,
                learning_framework='Philippine ECCD Council NELF & ELDS',
                description='Official play-based early learning curriculum guide for Lucena City Child Development Centers.',
                learning_domains=['Gross Motor', 'Fine Motor', 'Self-Help', 'Receptive Language', 'Expressive Language', 'Cognitive', 'Social-Emotional'],
                weekly_focus='Thematic weekly learning blocks covering Self, Family, Community, and Environment.',
                required_activities='Circle time, storytelling, manipulative play, outdoor gross motor games, and art expression.',
                materials_guidance='Locally crafted storybooks, wooden blocks, flashcards, clay, crayons, and sensory kits.',
                assessment_guidance='Conduct Revised Philippine ECCD Checklist (Child\'s Record 2) at beginning, mid-year, and end of year.',
                adaptation_guidance='Provide visual schedules, tactile manipulatives, and peer-buddy scaffolding for children needing extra support.',
                status='active',
                created_by=staff_user or admin_user,
            )

        plans_updated = 0
        for idx, plan in enumerate(CurriculumPlan.objects.select_related('cdc').order_by('id')):
            changed = False
            if not plan.curriculum_title:
                plan.curriculum_title = f'{plan.cdc.barangay.name} Pre-K1 & Pre-K2 Play-Based Implementation Plan'
                changed = True
            if not plan.implementation_period:
                plan.implementation_period = f'Q1–Q4 {current_ay.name}'
                changed = True
            if not plan.daily_schedule:
                plan.daily_schedule = '8:00 Arrival & Free Play · 8:30 Circle Time · 9:00 Thematic Learning · 9:45 Handwashing & Feeding · 10:15 Storytelling & Art · 11:00 Outdoor Play & Dismissal'
                changed = True
            if not plan.activity_areas_description:
                plan.activity_areas_description = 'Organized classroom learning corners: Reading Nook, Blocks & Manipulatives Area, Dramatic Play Corner, Art & Writing Table, and Outdoor Motor Space.'
                changed = True
            if not plan.materials_used:
                plan.materials_used = 'ECCD Learning Resource Packages (LRP 1–8), bilingual Filipino-English picture books, alphabet blocks, counting beads, crayons, and playdough.'
                changed = True
            if not plan.child_participation:
                plan.child_participation = 'Children actively participate in daily group routines, choose learning corners, express ideas during storytelling, and collaborate in play.'
                changed = True
            if not plan.special_needs_adaptations:
                plan.special_needs_adaptations = 'Individualized seating, visual routine cards, simplified verbal cues, and close parent-CDW coordination for emerging learners.'
                changed = True
            if not plan.evidence_notes or 'sample' in plan.evidence_notes.lower():
                plan.evidence_notes = 'Weekly lesson logs, verified child activity portfolios, and classroom routine photos archived at the center.'
                changed = True
            if not plan.notes:
                plan.notes = 'Aligned with ECCD Council NELF/ELDS standards and reviewed during quarterly CSWDO supervisory visits.'
                changed = True
            if not plan.review_remarks:
                plan.review_remarks = 'Verified aligned with ECCD NELF/ELDS play-based competencies and daily routine requirements.'
                changed = True
            if changed:
                plan.save()
                plans_updated += 1

        # Fill missing records for the 1-3 CDCs lacking CurriculumPlan / FeedingProgram / PhysEnv / Emergency / Interaction / AnnualEval / SupVisit
        added_missing_cdc_records = 0
        for idx, cdc in enumerate(all_cdcs):
            cdw = cdc.assigned_cdw or staff_user or admin_user
            if not CurriculumPlan.objects.filter(cdc=cdc).exists():
                CurriculumPlan.objects.create(
                    cdc=cdc,
                    guide=guide,
                    school_year=current_ay.name,
                    curriculum_title=f'{cdc.barangay.name} Pre-K1 & Pre-K2 Play-Based Implementation Plan',
                    implementation_period=f'Q1–Q4 {current_ay.name}',
                    nelf_aligned=True,
                    elds_aligned=True,
                    play_based=True,
                    learning_domains=['Gross Motor', 'Fine Motor', 'Self-Help', 'Language', 'Cognitive', 'Social-Emotional'],
                    daily_schedule='8:00 Arrival & Free Play · 8:30 Circle Time · 9:00 Thematic Learning · 9:45 Handwashing & Feeding · 10:15 Storytelling & Art · 11:00 Outdoor Play',
                    activity_areas_description='Reading Nook, Manipulatives Area, Dramatic Play Corner, and Art Table.',
                    materials_used='ECCD Learning Resource Packages (LRP 1–8), picture books, blocks, and art kits.',
                    child_participation='Active group participation across daily routines and guided play centers.',
                    special_needs_adaptations='Visual cues, flexible pacing, and guided small-group support.',
                    evidence_notes='Weekly lesson logs and verified child learning portfolios maintained on site.',
                    parent_shared=True,
                    notes='Aligned with ECCD Council NELF/ELDS standards.',
                    status='verified',
                    review_remarks='Verified complete by CSWDO monitoring staff.',
                    submitted_on=timezone.now() - timedelta(days=30),
                    reviewed_by=staff_user,
                    reviewed_on=timezone.now() - timedelta(days=20),
                    recorded_by=cdw,
                )
                added_missing_cdc_records += 1

            if not FeedingProgram.objects.filter(cdc=cdc).exists():
                fp = FeedingProgram.objects.create(
                    title=f'{cdc.barangay.name} 120-Day Supplemental Feeding Cycle',
                    cdc=cdc,
                    created_by=cdw,
                    start_date=date(today.year, 1, 12),
                    target_feeding_days=120,
                    schedule_type='daily',
                    budget_allocation=Decimal('72000.00'),
                    target_beneficiaries=max(15, cdc.current_enrollment or 20),
                    notes='DSWD/CSWDO Supplemental Feeding Program with cycle menu monitored by Barangay Nutrition Scholar.',
                    status='active',
                )
                for d_off in range(5):
                    f_date = today - timedelta(days=7 + d_off)
                    FeedingDay.objects.get_or_create(
                        program=fp,
                        feeding_date=f_date,
                        defaults={
                            'status': 'completed',
                            'beneficiaries_served': max(12, cdc.current_enrollment or 16),
                            'attendance_count': max(12, cdc.current_enrollment or 16),
                            'meals_served': max(12, cdc.current_enrollment or 16),
                            'notes': 'Served hot nutritious meal (monggo guisado / arroz caldo with malunggay and boiled egg).',
                            'recorded_by': cdw,
                            'recorded_at': timezone.now(),
                            'auto_generated': False,
                        },
                    )
                added_missing_cdc_records += 1

            if not PhysicalEnvironmentAssessment.objects.filter(cdc=cdc).exists():
                PhysicalEnvironmentAssessment.objects.create(
                    cdc=cdc,
                    assessment_date=today - timedelta(days=40),
                    has_safe_water_supply=True,
                    has_functional_sanitation=True,
                    has_stable_electricity=True,
                    classroom_area=Decimal(str(int(cdc.total_area or 52))),
                    building_type_observed=cdc.building_type or 'barangay',
                    building_condition='safe',
                    handwashing_station_available=True,
                    outdoor_play_area_available=True,
                    outdoor_area_fenced=True,
                    proper_drainage=True,
                    fire_safety_equipment_available=True,
                    notes='Classroom well-ventilated, child-sized furniture verified, and safety hazards cleared.',
                    assessed_by=staff_user or admin_user,
                )
                added_missing_cdc_records += 1

            if not EmergencyReadiness.objects.filter(cdc=cdc).exists():
                EmergencyReadiness.objects.create(
                    cdc=cdc,
                    assessment_date=today - timedelta(days=35),
                    has_first_aid_kit=True,
                    first_aid_kit_checked_on=today - timedelta(days=15),
                    fire_safety_equipment_available=True,
                    last_drill_date=today - timedelta(days=60),
                    drills_this_year=2,
                    emergency_contact_name='Lucena City CDRRMO / Barangay Tanod Desk',
                    emergency_contact_number='(042) 710-2525',
                    notes='First-aid supplies complete, evacuation route posted near doorway, and earthquake drill logged.',
                    assessed_by=staff_user or admin_user,
                )
                added_missing_cdc_records += 1

            if not InteractionObservation.objects.filter(cdc=cdc).exists():
                InteractionObservation.objects.create(
                    cdc=cdc,
                    observation_date=today - timedelta(days=30),
                    staff_child_interaction_rating='supportive',
                    child_child_interaction_rating='supportive',
                    fairness_and_inclusion_observed=True,
                    independence_support_observed=True,
                    positive_behavior_guidance_observed=True,
                    routines_and_transitions_supportive=True,
                    strengths='Warm, responsive CDW tone; children encouraged to share, take turns, and speak confidently.',
                    concerns='Minor crowding during handwashing transitions; staggered group queuing recommended.',
                    follow_up_actions='Maintain positive discipline cues and review staggered transition routine next visit.',
                    notes='Classroom interaction observed during morning circle time and free play.',
                    observed_by=staff_user or admin_user,
                )
                added_missing_cdc_records += 1

            if not AnnualEvaluation.objects.filter(cdc=cdc).exists():
                AnnualEvaluation.objects.create(
                    cdc=cdc,
                    school_year=current_ay.name,
                    evaluation_date=today - timedelta(days=25),
                    stakeholder_inputs_summary='Joint consultation with Barangay Council, PTA officers, BHW, and BNS confirmed strong community support.',
                    strengths='Consistent feeding implementation, organized child portfolios, and active parent seminar attendance.',
                    areas_for_improvement='Expand outdoor manipulative toys and schedule quarterly refresher first-aid drills.',
                    readiness_status='ready' if cdc.is_accredited else 'progressing',
                    evaluated_by=staff_user or admin_user,
                )
                added_missing_cdc_records += 1

            if not SupervisoryVisit.objects.filter(cdc=cdc).exists():
                SupervisoryVisit.objects.create(
                    cdc=cdc,
                    visit_date=today - timedelta(days=20),
                    supervisor=staff_user or admin_user,
                    findings='Attendance logbooks, daily feeding tally sheets, and child ECCD checklists are organized and up to date.',
                    recommendations='Continue monthly parent effectiveness check-ins and update growth monitoring charts quarterly.',
                    follow_up_due=today + timedelta(days=90),
                    status='completed',
                )
                added_missing_cdc_records += 1

        # ── 8. CHILD PROTECTION, FEEDING DAYS, REGISTRATION REQUESTS ──────────
        prot_updated = 0
        for rec in ChildProtectionRecord.objects.all():
            changed = False
            if not rec.staff_training_last_date:
                rec.staff_training_last_date = today - timedelta(days=90)
                changed = True
            if not rec.parent_orientation_last_date:
                rec.parent_orientation_last_date = today - timedelta(days=60)
                changed = True
            if not rec.external_referral_agency:
                rec.external_referral_agency = 'CSWDO Lucena City & Barangay Council for the Protection of Children (BCPC)'
                changed = True
            if not rec.notes:
                rec.notes = 'Written Child Protection & Positive Discipline Policy posted; referral pathway coordinated with BCPC and CSWDO.'
                changed = True
            if changed:
                rec.save()
                prot_updated += 1

        fday_updated = FeedingDay.objects.filter(notes='').update(
            notes='Served hot nutritious supplemental meal per DSWD/CSWDO 120-day cycle menu.'
        )

        reg_updated = 0
        for reg in CDCRegistrationRequest.objects.all():
            if not reg.proposed_cdw_email:
                slug = (reg.proposed_cdw_name or f'cdw_{reg.id}').lower().replace('.', '').replace(' ', '.')
                reg.proposed_cdw_email = f'{slug}@lucenacswdo.gov.ph'
                reg.save(update_fields=['proposed_cdw_email'])
                reg_updated += 1

        self.stdout.write(self.style.SUCCESS(
            f'Real-life data enrichment complete: '
            f'Users={users_updated}, CDCs={cdcs_updated}, Children={children_updated}, '
            f'Trainings={trainings_updated}, HealthRecords={health_updated}, '
            f'ECCDChecklists={eccd_updated}, CurriculumPlans={plans_updated}, '
            f'MissingCDCRecordsAdded={added_missing_cdc_records}, '
            f'ChildProtection={prot_updated}, FeedingDays={fday_updated}, '
            f'RegistrationRequests={reg_updated}.'
        ))
