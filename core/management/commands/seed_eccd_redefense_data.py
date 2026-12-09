from datetime import date
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from core.accreditation_checklist import get_accreditation_checklist
from core.models import (
    AccreditationRequest,
    AuthorityDocument,
    Barangay,
    CDC,
    CDCRegistrationRequest,
    ESSENTIAL_ELEMENTS_TEMPLATE,
    PermitRecord,
    PreOpeningRequirement,
)
from core.serializers.accreditation_serializer import compute_checklist_scores
from core.services.preopening_service import SECTIONS
from core.services.report_file_service import ReportFileService
from core.views.accreditation_request_view import add_years, build_grant_to_operate_pdf


User = get_user_model()


def build_realistic_checklist_answers(checklist, target_total):
    """
    Build a deterministic 210-item answer dict that:
    - Sums to `target_total` (e.g., 204 for Level 3, 190 for Level 2, 170 for Level 1)
    - Guarantees EVERY SINGLE ONE of the 7 ECCD areas meets >= 75% minimum (CWR)
    """
    sections = checklist['sections']
    section_items = [sec['items'] for sec in sections]
    section_mins = [int(sec.get('minimum_score') or int(len(sec['items']) * 0.75 + 0.99)) for sec in sections]
    section_maxes = [len(items) for items in section_items]

    # Start every section at full marks, then deduct evenly down to target_total while never dropping below min
    counts = list(section_maxes)
    to_deduct = max(0, sum(counts) - target_total)
    idx = 0
    guard = 0
    while to_deduct > 0 and guard < 1000:
        guard += 1
        s = idx % len(counts)
        if counts[s] > section_mins[s] + 1 or (counts[s] > section_mins[s] and to_deduct <= len(counts)):
            counts[s] -= 1
            to_deduct -= 1
        idx += 1

    answers = {}
    for s_idx, items in enumerate(section_items):
        yes_target = counts[s_idx]
        for i_idx, item in enumerate(items):
            if i_idx < yes_target:
                answers[item['id']] = {'compliance': 'yes', 'remarks': 'Verified during document review and site visit.'}
            else:
                answers[item['id']] = {'compliance': 'no', 'remarks': 'Recommended for enhancement in next monitoring cycle.'}
    return answers


def build_section_pdf(cdc, section_def, data):
    lines = [
        'REPUBLIC OF THE PHILIPPINES',
        'CITY GOVERNMENT OF LUCENA — CSWDO',
        f'ECCD RECOGNITION DOCUMENTARY PROOF ({section_def["eccd_ref"]})',
        '',
        f'Child Development Center: {cdc.name}',
        f'Barangay: {cdc.barangay.name}, Lucena City, Quezon',
        f'Requirement Section: {section_def["title"]}',
        '',
        'VERIFIED DETAILS & MEANS OF VERIFICATION:',
    ]
    for field in section_def['fields']:
        val = data.get(field['key'])
        if isinstance(val, list):
            lines.append(f'  - {field["label"]}:')
            for item in val:
                lines.append(f'      [X] {item}')
        else:
            lines.append(f'  - {field["label"]}: {val}')
    lines.extend([
        '',
        'Certified True & Verified for ECCD Council Document Review (DR).',
        f'Prepared by: {cdc.assigned_cdw.username if cdc.assigned_cdw else "Assigned CDW"}',
    ])
    return ReportFileService._build_pdf_from_pages([lines])


def populate_cdc_requirements(cdc, barangay_captain_name):
    today = timezone.localdate()
    cdw_label = (
        f'{cdc.assigned_cdw.first_name} {cdc.assigned_cdw.last_name}'.strip()
        or cdc.assigned_cdw.username
        if cdc.assigned_cdw else 'Assigned Child Development Worker'
    )
    section_payloads = {
        'basic': {
            'letter_date': str(date(today.year, 1, 15)),
            'target_cycle': 'Recognition Renewal' if cdc.is_accredited else 'Initial Recognition Application',
            'programs_offered': ['Toddlers (1–2 years old)', 'Pre-K1 (3–3.11 years old)', 'Pre-K2 (4–4.11 years old)'],
            'operating_days': 'Monday – Friday',
            'operating_hours': cdc.operating_hours or '8:00 AM – 12:00 PM / 1:00 PM – 4:00 PM',
            'capacity': str(cdc.max_capacity or 30),
        },
        'staff': {
            'cdw_education': "Bachelor's Degree in Early Childhood / Education" if cdc.id % 2 == 1 else 'College Graduate (Other Course with ECCD Units)',
            'eccd_training_hours': str(120 if cdc.id % 3 == 1 else 80),
            'total_staff': str(max(2, cdc.total_staff or 2)),
            'volunteers_count': str(max(2, cdc.volunteers or 3)),
            'staff_checklist': [
                'Updated 201 Personnel File',
                'ECCD / DSWD Competency Training Certificate',
                'First-Aid / Child Safety Orientation Certificate',
                'LGU / Barangay Designation or Appointment Paper',
            ],
        },
        'facility': {
            'floor_area_sqm': str(int(cdc.total_area or 52)),
            'building_type': 'Dedicated Barangay Child Development Center',
            'facility_checklist': [
                'Clean Potable Drinking Water Supply',
                'Child-Sized Toilet & Handwashing Station',
                'Safe Electrical Wiring & Proper Lighting',
                'Adequate Classroom Ventilation',
                'Safe Indoor / Outdoor Play Area',
                'Hazard-Free Doors, Windows & Furniture',
            ],
        },
        'safety': {
            'safety_checklist': [
                'Valid CHO Sanitary Permit / Health Clearance',
                'Functional First-Aid Kit & Medication Logbook',
                'Posted Emergency & Disaster Evacuation Plan',
                'Child Protection & Positive Discipline Policy',
                'Health & Nutrition Referral Protocol (BHW / BNS)',
                'Sanitized Feeding Utensils & Water Potability',
            ],
            'emergency_hotline': '(042) 710-2525 / Lucena CDRRMO',
        },
        'program': {
            'program_checklist': [
                'National Early Learning Framework (NELF) / ECCD Curriculum Guide',
                'Posted Daily Classroom Schedule & Routine',
                'Philippine ECCD Checklist Child Assessment Records',
                'Supplemental Feeding Cycle Menu & Intake Sheets',
                'Active PTA / PTWA & Parent Effectiveness Service (PES) Seminars',
            ],
            'assessment_frequency': 'Pre-Test & Post-Test (Twice a Year)',
        },
        'documents': {
            'iat_members': [
                'Child Development Worker / Teacher (Team Head)',
                'Barangay Captain / Authorized Barangay Representative',
                'Barangay Nutrition Scholar (BNS)',
                'Barangay Health Worker (BHW)',
                'PTA / PTWA President',
            ],
            'iat_assessment_date': str(date(today.year, 1, 10)),
            'iat_chair_name': cdw_label,
            'barangay_captain_name': barangay_captain_name,
        },
    }

    for section_def in SECTIONS:
        key = section_def['key']
        data = section_payloads[key]
        rec, _ = PreOpeningRequirement.objects.get_or_create(cdc=cdc, section=key)
        rec.data = data
        pdf_bytes = build_section_pdf(cdc, section_def, data)
        safe_slug = cdc.barangay.name.lower().replace(' ', '_').replace('-', '_')
        filename = f'{safe_slug}_{key}_mov.pdf'
        rec.evidence.save(filename, ContentFile(pdf_bytes), save=True)


class Command(BaseCommand):
    help = 'Clean inconsistent CDC accreditation/requirement data and seed realistic ECCD redefense demo records.'

    @transaction.atomic
    def handle(self, *args, **options):
        checklist = get_accreditation_checklist()
        today = timezone.localdate()

        admin_user = User.objects.filter(role='admin', is_active=True).first()
        staff_user = User.objects.filter(role='staff', is_active=True).first()

        # 1. Seed Barangay Official Demo Accounts
        barangay_accounts = [
            ('brgy_cotta', 'Cotta', 'Hon. Roberto', 'Mendoza'),
            ('brgy_dalahican', 'Dalahican', 'Hon. Danilo', 'Villanueva'),
            ('brgy_gulang_gulang', 'Gulang-gulang', 'Hon. Elena', 'Ramos'),
            ('brgy_ibabang_dupay', 'Ibabang Dupay', 'Hon. Ricardo', 'Bautista'),
            ('brgy_bocohan', 'Bocohan', 'Hon. Marites', 'Alvarez'),
        ]
        created_brgy_users = {}
        for username, brgy_name, first_name, last_name in barangay_accounts:
            brgy = Barangay.objects.filter(name__iexact=brgy_name).first()
            if not brgy:
                continue
            user, created = User.objects.get_or_create(
                username=username,
                defaults={
                    'email': f'{username}@lucena.gov.ph',
                    'first_name': first_name,
                    'last_name': last_name,
                    'role': 'barangay',
                    'office_source': 'barangay',
                    'barangay': brgy,
                    'department': f'Barangay {brgy.name} LGU',
                    'position': 'Punong Barangay / ECCD Focal',
                    'is_active': True,
                    'created_by': admin_user,
                },
            )
            user.role = 'barangay'
            user.office_source = 'barangay'
            user.barangay = brgy
            user.department = f'Barangay {brgy.name} LGU'
            user.position = 'Punong Barangay / ECCD Focal'
            user.is_active = True
            user.set_password('Barangay@2026')
            user.save()
            created_brgy_users[brgy.name.lower()] = user

        # 2. Repair ALL CDCs + Populate Requirements + Fix Scores & Contradictions
        fixed_accredited = 0
        fixed_contradictions = 0
        # Target scores: Cotta gets 204 (Level 3, 97.1%, 5 yrs); others get realistic Level 1/2/3 variety
        score_cycle = [204, 192, 186, 174, 206, 189, 168, 202, 195, 177, 184, 205, 171, 194, 188]

        all_cdcs = CDC.objects.select_related('barangay', 'assigned_cdw').order_by('id')
        for idx, cdc in enumerate(all_cdcs):
            brgy_user = created_brgy_users.get(cdc.barangay.name.lower())
            captain_name = (
                f'{brgy_user.first_name} {brgy_user.last_name}'.strip()
                if brgy_user else f'Punong Barangay of {cdc.barangay.name}'
            )

            cdc.cdc_type = cdc.cdc_type or 'public'
            cdc.registration_status = 'registered'
            if not cdc.registration_number:
                cdc.registration_number = f'REG-LCN-2025-{cdc.id:04d}'
            if brgy_user and not cdc.registered_by_id:
                cdc.registered_by = brgy_user

            latest_req = AccreditationRequest.objects.filter(cdc=cdc).order_by('-requested_at', '-id').first()

            # Check for contradiction (like Gulang-gulang & Dalahican marked accredited while latest request is under_evaluation / needs_revision)
            if latest_req and latest_req.status in ('under_evaluation', 'needs_revision', 'pending_review', 'forwarded_to_admin'):
                populate_cdc_requirements(cdc, captain_name)
                if cdc.is_accredited or cdc.accreditation_status == 'accredited':
                    cdc.is_accredited = False
                    cdc.accreditation_status = 'under_review'
                    cdc.recognition_level = ''
                    cdc.license_number = None
                    cdc.license_expiry_date = None
                    cdc.accreditation_date = None
                    cdc.save()
                    fixed_contradictions += 1
                else:
                    cdc.save(update_fields=['cdc_type', 'registration_status', 'registration_number', 'registered_by', 'updated_at'])
                continue

            if latest_req and latest_req.status == 'approved':
                populate_cdc_requirements(cdc, captain_name)
                is_cotta = 'cotta' in cdc.name.lower() or 'cotta' in cdc.barangay.name.lower()
                target_score = 204 if is_cotta else score_cycle[idx % len(score_cycle)]
                answers = build_realistic_checklist_answers(checklist, target_score)
                scores = compute_checklist_scores(answers, checklist, passing_percentage=75)
                validity_years = scores['validity_years']
                level_short = scores['recognition_level_short']
                issued_on = cdc.accreditation_date or date(today.year, 2, 10)
                expiry_date = add_years(issued_on, validity_years)
                cert_no = cdc.license_number or f'GTO-LCN-{issued_on:%Y}-{cdc.id:04d}'

                latest_req.checklist_snapshot = checklist
                latest_req.checklist_answers = answers
                latest_req.total_score = scores['total_score']
                latest_req.max_score = scores['max_score']
                latest_req.percentage = scores['percentage']
                latest_req.eligibility_result = scores['eligibility_result']
                latest_req.sections_needing_improvement = scores['sections_needing_improvement']
                latest_req.staff_evaluator = latest_req.staff_evaluator or staff_user
                latest_req.admin_approver = latest_req.admin_approver or admin_user
                latest_req.staff_remarks = (
                    f'Document Review (MOVs), classroom observation, and IAT interview completed. '
                    f'All 7 ECCD areas exceeded the 75% minimum standard ({scores["total_score"]}/210, {scores["percentage"]}%). '
                    f'Recommended for {scores["eligibility_result"]}.'
                )
                latest_req.admin_remarks = (
                    f'Approved for {level_short} Recognition ({validity_years}-year validity) pursuant to ECCD Council Guidelines.'
                )
                latest_req.save()

                cdc.is_accredited = True
                cdc.accreditation_status = 'accredited'
                cdc.recognition_level = level_short
                cdc.accreditation_date = issued_on
                cdc.license_number = cert_no
                cdc.license_expiry_date = expiry_date
                cdc.accredited_by = cdc.accredited_by or admin_user
                cdc.accreditation_notes = latest_req.admin_remarks
                cdc.save()

                PermitRecord.objects.filter(cdc=cdc).update(expires_on=expiry_date, issued_on=issued_on)
                auth_doc = AuthorityDocument.objects.filter(cdc=cdc, document_type='authority_to_operate').first()
                if not auth_doc:
                    auth_doc = AuthorityDocument.objects.create(
                        cdc=cdc,
                        document_type='authority_to_operate',
                        title=f'Certificate of Recognition ({level_short})',
                        document_number=cert_no,
                        issued_on=issued_on,
                        expires_on=expiry_date,
                        notes=latest_req.admin_remarks,
                        verified_by=admin_user,
                    )
                else:
                    auth_doc.title = f'Certificate of Recognition ({level_short})'
                    auth_doc.document_number = cert_no
                    auth_doc.issued_on = issued_on
                    auth_doc.expires_on = expiry_date
                    auth_doc.notes = latest_req.admin_remarks
                    auth_doc.save()
                pdf_bytes = build_grant_to_operate_pdf(latest_req, cert_no, issued_on, validity_years, expiry_date)
                auth_doc.file.save(f'certificate_of_recognition_{cert_no}.pdf', ContentFile(pdf_bytes), save=True)
                fixed_accredited += 1
            else:
                cdc.save(update_fields=['cdc_type', 'registration_status', 'registration_number', 'registered_by', 'updated_at'])

        # 3. Seed 3 Realistic Barangay CDCRegistrationRequest Demo Records
        all_yes_elements = {
            row['id']: {'answer': 'yes', 'remarks': 'Verified by Barangay LGU.'}
            for row in ESSENTIAL_ELEMENTS_TEMPLATE
        }
        partial_elements = {
            row['id']: {
                'answer': 'no' if row['id'] in ('e4', 'e10') else 'yes',
                'remarks': 'Pending walkway ramp and volunteer list.' if row['id'] in ('e4', 'e10') else 'Complied.',
            }
            for row in ESSENTIAL_ELEMENTS_TEMPLATE
        }

        demo_registrations = [
            {
                'brgy_key': 'cotta',
                'cdc_name': 'Barangay Cotta Purok 7 Annex Child Development Center',
                'address': 'Purok 7, Barangay Cotta, Lucena City, Quezon',
                'captain': 'Hon. Roberto Mendoza',
                'proposed_cdw': 'Maria Clarissa Santos',
                'contact_person': 'Kagawad Lorna De Guzman',
                'contact_number': '0917-552-1048',
                'status': 'pending_review',
                'elements': all_yes_elements,
                'barangay_remarks': 'New annex CDC endorsed by Sangguniang Barangay Resolution No. 2026-14 to serve Purok 7 families.',
                'staff_remarks': '',
                'lat': 13.9248,
                'lng': 121.6215,
            },
            {
                'brgy_key': 'ibabang dupay',
                'cdc_name': 'Barangay Ibabang Dupay Sitio Silangan Child Development Center',
                'address': 'Sitio Silangan, Barangay Ibabang Dupay, Lucena City, Quezon',
                'captain': 'Hon. Ricardo Bautista',
                'proposed_cdw': 'Jocelyn P. Magtibay',
                'contact_person': 'Sec. Arlene Cruz',
                'contact_number': '0918-443-8821',
                'status': 'verified_by_staff',
                'elements': all_yes_elements,
                'barangay_remarks': 'Appendix A & B accomplished with BHW and BNS support.',
                'staff_remarks': 'All 10 Appendix B Essential Elements verified on site. Barangay endorsement and facility photo complete. Forwarded to CSWDO Admin for final approval and CDW assignment.',
                'lat': 13.9385,
                'lng': 121.6282,
            },
            {
                'brgy_key': 'bocohan',
                'cdc_name': 'Barangay Bocohan Sitio Maliit Child Development Center',
                'address': 'Sitio Maliit, Barangay Bocohan, Lucena City, Quezon',
                'captain': 'Hon. Marites Alvarez',
                'proposed_cdw': 'Grace Ann Reyes',
                'contact_person': 'Kagawad Noel Perez',
                'contact_number': '0920-611-3390',
                'status': 'needs_revision',
                'elements': partial_elements,
                'barangay_remarks': 'Initial registration submission for Sitio Maliit daycare room.',
                'staff_remarks': 'Please confirm community accessibility (Element #4) and attach the updated list of parent volunteers (Element #10) plus a clear classroom photo before resubmission.',
                'lat': 13.9522,
                'lng': 121.5940,
            },
        ]

        seeded_regs = 0
        for spec in demo_registrations:
            brgy_user = created_brgy_users.get(spec['brgy_key'])
            if not brgy_user or not brgy_user.barangay:
                continue
            reg, created = CDCRegistrationRequest.objects.get_or_create(
                cdc_name=spec['cdc_name'],
                barangay=brgy_user.barangay,
                defaults={
                    'submitted_by': brgy_user,
                    'cdc_type': 'public',
                    'public_subtype': 'barangay',
                    'address': spec['address'],
                    'establishment_date': date(today.year, 1, 20),
                    'programs_offered': ['toddlers', 'prek1', 'prek2'],
                    'barangay_captain_name': spec['captain'],
                    'proposed_cdw_name': spec['proposed_cdw'],
                    'contact_person': spec['contact_person'],
                    'contact_number': spec['contact_number'],
                    'email': f'{brgy_user.username}@lucena.gov.ph',
                    'operating_days': 'Monday – Friday',
                    'operating_hours': '8:00 AM – 12:00 PM',
                    'building_type': 'barangay',
                    'total_area': 50.0,
                    'max_capacity': 30,
                    'capacity_per_session': 30,
                    'sessions_per_day': 1,
                    'latitude': spec['lat'],
                    'longitude': spec['lng'],
                    'essential_elements': spec['elements'],
                    'status': spec['status'],
                    'barangay_remarks': spec['barangay_remarks'],
                    'staff_reviewer': staff_user if spec['status'] in ('verified_by_staff', 'needs_revision') else None,
                    'staff_remarks': spec['staff_remarks'],
                    'staff_reviewed_at': timezone.now() if spec['status'] in ('verified_by_staff', 'needs_revision') else None,
                },
            )
            if created or not reg.endorsement_file:
                endorsement_pdf = ReportFileService._build_pdf_from_pages([[
                    'REPUBLIC OF THE PHILIPPINES',
                    f'BARANGAY {brgy_user.barangay.name.upper()}, LUCENA CITY',
                    'SANGGUNIANG BARANGAY RESOLUTION & CDC ENDORSEMENT',
                    '',
                    f'Center Name: {reg.cdc_name}',
                    f'Address: {reg.address}',
                    f'Punong Barangay: {reg.barangay_captain_name}',
                    f'Proposed CDW: {reg.proposed_cdw_name}',
                    '',
                    'RESOLVED: That Barangay LGU officially endorses the registration of this Public CDC',
                    'with the Office of the City Mayor through the CSWDO pursuant to ECCD Guidelines Sec. 1.3.',
                ]])
                reg.endorsement_file.save(
                    f'{brgy_user.username}_barangay_endorsement.pdf',
                    ContentFile(endorsement_pdf),
                    save=False,
                )
            if created or not reg.facility_photo:
                facility_pdf = ReportFileService._build_pdf_from_pages([[
                    'CITY GOVERNMENT OF LUCENA — BARANGAY LGU',
                    'FACILITY & CLASSROOM DOCUMENTATION SHEET',
                    '',
                    f'Center: {reg.cdc_name}',
                    f'Floor Area: {reg.total_area} sq.m. · Capacity: {reg.max_capacity} children',
                    'Utilities: Potable Water [X] · Child-Sized Toilet [X] · Electricity [X]',
                    'Safe, well-ventilated learning space inspected by Barangay Officials.',
                ]])
                reg.facility_photo.save(
                    f'{brgy_user.username}_facility_documentation.pdf',
                    ContentFile(facility_pdf),
                    save=False,
                )
            reg.save()
            seeded_regs += 1

        self.stdout.write(self.style.SUCCESS(
            f'ECCD redefense data seeded cleanly: '
            f'{len(created_brgy_users)} Barangay accounts, '
            f'{fixed_accredited} accredited CDCs repaired with 6 MOV PDFs & realistic Level 1/2/3 scores, '
            f'{fixed_contradictions} status contradictions fixed, '
            f'{seeded_regs} Barangay CDC registration demo requests ready.'
        ))
