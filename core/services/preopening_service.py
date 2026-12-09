SECTIONS = [
    {
        'key': 'basic',
        'eccd_ref': 'ECCD Section 3.3.2',
        'title': 'Letter of Intent & Center Profile',
        'description': 'Official Letter of Intent addressed to the City Mayor through CSWDO and verified operating details.',
        'evidence_label': 'Signed Letter of Intent for Recognition (PDF / JPG / PNG)',
        'evidence_required': True,
        'fields': [
            {'key': 'letter_date', 'label': 'Date of Letter of Intent', 'kind': 'date'},
            {
                'key': 'target_cycle',
                'label': 'Application Type',
                'kind': 'select',
                'options': [
                    'Initial Recognition Application',
                    'Recognition Renewal',
                    'Recognition Level Upgrade',
                ],
            },
            {
                'key': 'programs_offered',
                'label': 'Early Childhood Programs Offered (ECCD Appendix A)',
                'kind': 'checkbox_group',
                'options': [
                    'Infants (0–11 months)',
                    'Toddlers (1–2 years old)',
                    'Pre-K1 (3–3.11 years old)',
                    'Pre-K2 (4–4.11 years old)',
                ],
            },
            {
                'key': 'operating_days',
                'label': 'Operating Days',
                'kind': 'select',
                'options': ['Monday – Friday', 'Monday – Saturday', 'Custom Schedule'],
            },
            {'key': 'operating_hours', 'label': 'Operating Hours', 'kind': 'text', 'placeholder': 'e.g., 8:00 AM – 12:00 PM / 1:00 PM – 4:00 PM'},
            {'key': 'capacity', 'label': 'Target Enrollment Capacity', 'kind': 'number', 'min': 1, 'max': 10000},
        ],
    },
    {
        'key': 'staff',
        'eccd_ref': 'ECCD Area IV',
        'title': 'Staff Qualifications & Trainings',
        'description': 'Credentials, ECCD training hours, and 201 documentation for the Child Development Worker and support staff.',
        'evidence_label': 'CDW Credentials, Diploma & ECCD Training Certificates (PDF / JPG / PNG)',
        'evidence_required': True,
        'fields': [
            {
                'key': 'cdw_education',
                'label': 'CDW Highest Educational Attainment',
                'kind': 'select',
                'options': [
                    "Bachelor's Degree in Early Childhood / Education",
                    'College Graduate (Other Course with ECCD Units)',
                    'College Level with ECCD / DSWD Training',
                    'High School Graduate with DSWD / ECCD Accreditation',
                ],
            },
            {'key': 'eccd_training_hours', 'label': 'Completed ECCD / Early Learning Training Hours', 'kind': 'number', 'min': 0, 'max': 5000},
            {'key': 'total_staff', 'label': 'Total Assigned CDC Staff', 'kind': 'number', 'min': 1, 'max': 500},
            {'key': 'volunteers_count', 'label': 'Active Parent / Barangay Volunteers', 'kind': 'number', 'min': 0, 'max': 500},
            {
                'key': 'staff_checklist',
                'label': 'Verified Staff Documentary Means of Verification (MOVs)',
                'kind': 'checkbox_group',
                'options': [
                    'Updated 201 Personnel File',
                    'ECCD / DSWD Competency Training Certificate',
                    'First-Aid / Child Safety Orientation Certificate',
                    'LGU / Barangay Designation or Appointment Paper',
                ],
            },
        ],
    },
    {
        'key': 'facility',
        'eccd_ref': 'ECCD Area II',
        'title': 'Physical Environment & Facility',
        'description': 'Classroom space, utilities, child-sized sanitation, and safety compliance of the physical center.',
        'evidence_label': 'Indoor/Outdoor Classroom Photos or Facility Inspection Clearance (PDF / JPG / PNG)',
        'evidence_required': True,
        'fields': [
            {'key': 'floor_area_sqm', 'label': 'Classroom Floor Area (sq.m.)', 'kind': 'number', 'min': 1, 'max': 10000},
            {
                'key': 'building_type',
                'label': 'Facility / Building Type',
                'kind': 'select',
                'options': [
                    'Dedicated Barangay Child Development Center',
                    'Barangay Hall Multi-Purpose Space',
                    'City / LGU Owned Building',
                    'School / Community Facility',
                    'Rented / Leased Facility',
                ],
            },
            {
                'key': 'facility_checklist',
                'label': 'Verified Physical Environment & Facility Standards',
                'kind': 'checkbox_group',
                'options': [
                    'Clean Potable Drinking Water Supply',
                    'Child-Sized Toilet & Handwashing Station',
                    'Safe Electrical Wiring & Proper Lighting',
                    'Adequate Classroom Ventilation',
                    'Safe Indoor / Outdoor Play Area',
                    'Hazard-Free Doors, Windows & Furniture',
                ],
            },
        ],
    },
    {
        'key': 'safety',
        'eccd_ref': 'ECCD Area I & III',
        'title': 'Health, Nutrition & Child Safety',
        'description': 'Sanitary clearance, emergency readiness, positive discipline, and health/nutrition referral protocols.',
        'evidence_label': 'CHO Sanitary Permit, Fire/Safety Clearance or Emergency Plan (PDF / JPG / PNG)',
        'evidence_required': True,
        'fields': [
            {
                'key': 'safety_checklist',
                'label': 'Verified Health, Nutrition & Protection Protocols',
                'kind': 'checkbox_group',
                'options': [
                    'Valid CHO Sanitary Permit / Health Clearance',
                    'Functional First-Aid Kit & Medication Logbook',
                    'Posted Emergency & Disaster Evacuation Plan',
                    'Child Protection & Positive Discipline Policy',
                    'Health & Nutrition Referral Protocol (BHW / BNS)',
                    'Sanitized Feeding Utensils & Water Potability',
                ],
            },
            {'key': 'emergency_hotline', 'label': 'Posted Emergency & Barangay Hotline Number', 'kind': 'text', 'placeholder': 'e.g., (042) 710-xxxx / BDRRMC Hotline'},
        ],
    },
    {
        'key': 'program',
        'eccd_ref': 'ECCD Area V & VI',
        'title': 'Curriculum, Routine & Family Linkages',
        'description': 'Early learning curriculum, daily classroom schedule, child developmental assessments, and PTA engagement.',
        'evidence_label': 'Daily Learning Schedule, Curriculum Guide or PTA Minutes (PDF / JPG / PNG)',
        'evidence_required': True,
        'fields': [
            {
                'key': 'program_checklist',
                'label': 'Verified Curriculum, Routine & Parent Engagement MOVs',
                'kind': 'checkbox_group',
                'options': [
                    'National Early Learning Framework (NELF) / ECCD Curriculum Guide',
                    'Posted Daily Classroom Schedule & Routine',
                    'Philippine ECCD Checklist Child Assessment Records',
                    'Supplemental Feeding Cycle Menu & Intake Sheets',
                    'Active PTA / PTWA & Parent Effectiveness Service (PES) Seminars',
                ],
            },
            {
                'key': 'assessment_frequency',
                'label': 'Child Developmental Assessment Schedule',
                'kind': 'select',
                'options': ['Pre-Test & Post-Test (Twice a Year)', 'Quarterly Assessment', 'Monthly Progress Tracking'],
            },
        ],
    },
    {
        'key': 'documents',
        'eccd_ref': 'ECCD Section 3.4 & Area VII',
        'title': 'Internal Assessment Team (IAT) & LGU Support',
        'description': 'Official Internal Assessment Team composition (CDW, Barangay Captain, BNS, BHW, PTA) and signed summary report.',
        'evidence_label': 'Signed Internal Assessment Summary & Barangay Endorsement (PDF / JPG / PNG)',
        'evidence_required': True,
        'fields': [
            {
                'key': 'iat_members',
                'label': 'Convened Internal Assessment Team (IAT) Members (ECCD Sec. 3.4.1)',
                'kind': 'checkbox_group',
                'options': [
                    'Child Development Worker / Teacher (Team Head)',
                    'Barangay Captain / Authorized Barangay Representative',
                    'Barangay Nutrition Scholar (BNS)',
                    'Barangay Health Worker (BHW)',
                    'PTA / PTWA President',
                ],
            },
            {'key': 'iat_assessment_date', 'label': 'Date Internal Assessment Completed', 'kind': 'date'},
            {'key': 'iat_chair_name', 'label': 'IAT Head (CDW / CDT Full Name)', 'kind': 'text', 'placeholder': 'Full name of Child Development Worker'},
            {'key': 'barangay_captain_name', 'label': 'Endorsing Barangay Captain Name', 'kind': 'text', 'placeholder': 'Punong Barangay full name'},
        ],
    },
]


def _field_is_filled(field, value):
    kind = field['kind']
    if kind == 'checkbox_group':
        return isinstance(value, list) and len(value) > 0
    if kind == 'number':
        return str(value if value is not None else '').strip() != ''
    return bool(str(value if value is not None else '').strip())


def section_status(section, record):
    data = record.data if (record and isinstance(record.data, dict)) else {}
    missing = [
        field['label']
        for field in section['fields']
        if not _field_is_filled(field, data.get(field['key']))
    ]
    if section.get('evidence_required') and not (record and record.evidence):
        missing.append(section.get('evidence_label') or 'Supporting document upload')
    return {'done': not missing, 'missing': missing}


def live_evidence_summary(cdc):
    """Auto-pulled real operational records from the CDC to connect Input -> Output."""
    from core.models import ChildHealthRecord, CurriculumPlan, FeedingProgram, ParentSeminar

    enrolled_children = cdc.current_enrollment or 0
    health_records_count = ChildHealthRecord.objects.filter(cdc=cdc).count()
    feeding_programs_count = FeedingProgram.objects.filter(cdc=cdc).count()
    parent_seminars_count = ParentSeminar.objects.filter(cdc=cdc).count()
    curriculum_plans_count = CurriculumPlan.objects.filter(cdc=cdc).count()

    return {
        'registration_status': cdc.registration_status,
        'registration_number': cdc.registration_number or f'REG-LCN-{cdc.created_at.year if cdc.created_at else 2026}-{cdc.id:04d}',
        'cdc_type': cdc.cdc_type,
        'enrolled_children': enrolled_children,
        'effective_capacity': cdc.effective_capacity,
        'health_records_count': health_records_count,
        'feeding_programs_count': feeding_programs_count,
        'parent_seminars_count': parent_seminars_count,
        'curriculum_plans_count': curriculum_plans_count,
    }


def preparation_summary(cdc):
    records = {record.section: record for record in cdc.preopening_requirements.all()}
    groups = []
    for section in SECTIONS:
        record = records.get(section['key'])
        state = section_status(section, record)
        groups.append({
            'key': section['key'],
            'eccd_ref': section.get('eccd_ref', ''),
            'label': section['title'],
            'title': section['title'],
            'description': section['description'],
            'next': section['description'],
            'has_file': bool(record and record.evidence),
            'filename': record.evidence.name.split('/')[-1] if (record and record.evidence) else '',
            **state,
            'status': 'Prepared' if state['done'] else 'Draft' if record else 'Not started',
        })
    completed = sum(group['done'] for group in groups)
    return {
        'groups': groups,
        'completedCount': completed,
        'readiness': round(completed / len(groups) * 100),
        'complete': completed == len(groups),
    }
