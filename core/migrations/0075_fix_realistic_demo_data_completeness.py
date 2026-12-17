import io
import os
from datetime import date, time
from decimal import Decimal
from django.conf import settings
from django.db import migrations
from django.utils import timezone


def _build_official_pdf(title, subtitle, lines):
    """Build a crisp, valid official CSWDO/Barangay PDF document using ReportLab."""
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    width, height = letter

    # Navy header band
    c.setFillColorRGB(0.06, 0.29, 0.58)
    c.rect(0, height - 92, width, 92, fill=1, stroke=0)
    c.setFillColorRGB(1, 1, 1)
    c.setFont('Helvetica-Bold', 14)
    c.drawString(48, height - 42, 'CITY SOCIAL WELFARE AND DEVELOPMENT OFFICE (CSWDO)')
    c.setFont('Helvetica', 10)
    c.drawString(48, height - 60, 'City Government of Lucena · Early Childhood Care and Development (ECCD) Division')
    c.setFont('Helvetica-Oblique', 9)
    c.drawString(48, height - 76, 'Official Accreditation Means of Verification (MOV) Documentary Proof')

    # Title block
    c.setFillColorRGB(0.08, 0.12, 0.2)
    c.setFont('Helvetica-Bold', 15)
    c.drawString(48, height - 128, title[:78])
    c.setFillColorRGB(0.32, 0.38, 0.46)
    c.setFont('Helvetica', 10)
    c.drawString(48, height - 146, subtitle[:95])

    c.setStrokeColorRGB(0.82, 0.86, 0.91)
    c.line(48, height - 158, width - 48, height - 158)

    y = height - 186
    c.setFillColorRGB(0.12, 0.16, 0.22)
    for label, value in lines:
        if y < 120:
            break
        c.setFont('Helvetica-Bold', 10)
        c.drawString(48, y, f'{label}:')
        c.setFont('Helvetica', 10)
        text = str(value or 'Verified')
        # Simple wrap at ~68 chars
        while text and y >= 120:
            c.drawString(195, y, text[:68])
            text = text[68:]
            y -= 16
        y -= 6

    # Certification & Signatory block
    c.setStrokeColorRGB(0.82, 0.86, 0.91)
    c.line(48, 128, width - 48, 128)
    c.setFont('Helvetica-Oblique', 9)
    c.setFillColorRGB(0.32, 0.38, 0.46)
    c.drawString(48, 110, 'Certified true and verified documentary proof submitted for ECCD Center Recognition / Accreditation.')
    c.setFont('Helvetica-Bold', 10)
    c.setFillColorRGB(0.08, 0.12, 0.2)
    c.drawString(48, 76, 'Verified by: CSWDO Lucena City — ECCD Accreditation Unit')
    c.setFont('Helvetica', 9)
    c.drawString(48, 60, 'Lucena City Government Complex, Barangay Isabang, Lucena City, Quezon')

    c.showPage()
    c.save()
    return buf.getvalue()


def _ensure_pdf_on_disk(rel_path, title, subtitle, lines):
    """Write a real PDF file to MEDIA_ROOT/rel_path if it does not exist on disk."""
    full_path = os.path.join(settings.MEDIA_ROOT, rel_path)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    if not os.path.exists(full_path) or os.path.getsize(full_path) < 200:
        pdf_bytes = _build_official_pdf(title, subtitle, lines)
        with open(full_path, 'wb') as f:
            f.write(pdf_bytes)


def _build_checklist_answers_for_target(template_answers, target_complied_count, staff_note):
    """Create a realistic checklist_answers dict matching a target complied item count."""
    keys = list(template_answers.keys())
    if not keys:
        return {}, 0.0, 0.0, 0.0
    answers = {}
    complied = 0
    total = len(keys)
    for idx, key in enumerate(keys):
        orig = template_answers[key] if isinstance(template_answers[key], dict) else {}
        is_complied = idx < target_complied_count
        if is_complied:
            complied += 1
        answers[key] = {
            **orig,
            'status': 'complied' if is_complied else 'not_complied',
            'score': 1 if is_complied else 0,
            'remarks': orig.get('remarks') or (
                'Verified compliant during CSWDO on-site & MOV review.'
                if is_complied else staff_note
            ),
        }
    pct = round((complied / total) * 100, 2) if total else 0.0
    return answers, float(complied), float(total), pct


def fix_realistic_demo_data(apps, schema_editor):
    from core.models import (
        AcademicYear, CDC, Child, ChildHealthRecord, ChildProtectionRecord,
        ParentSeminar, SpecialNeedsAssessment, AccreditationRequest,
        AuthorityDocument, PermitRecord, PreOpeningRequirement,
    )
    from django.contrib.auth import get_user_model
    from core.services.eccd_norms import (
        compute_eccd_age,
        raw_to_scaled_score,
        scaled_score_interpretation,
        sum_scaled_to_standard_score,
        interpret_standard_score,
    )

    def compute_eccd_domain_scores(cl, child=None, assessment_date=None):
        age_info = compute_eccd_age(
            getattr(child, 'date_of_birth', None),
            assessment_date=assessment_date,
            fallback_age=getattr(child, 'age', 4),
        )
        bracket = age_info.get('bracket') or '3.1-4.0'
        result = {'age_info': age_info, 'auto_computed': True, 'manual_override': False, 'scaled_scores': {}}
        sum_scaled = 0
        for d_key, items in (cl or {}).items():
            if not isinstance(items, dict):
                continue
            total = len(items)
            raw = sum(1 for v in items.values() if v is True or v == 'yes' or v == 1)
            unable = total - raw
            pct = int(round((raw / total) * 100)) if total else 0
            sc = raw_to_scaled_score(d_key, raw, bracket=bracket)
            interp = scaled_score_interpretation(sc)
            result[d_key] = {
                'total': total,
                'raw_score': raw,
                'unable_score': unable,
                'percent': pct,
                'scaled_score': sc,
                'auto_scaled_score': sc,
                'scaled_status': interp.get('status', 'average'),
                'scaled_label': interp.get('label', 'Average development'),
            }
            result['scaled_scores'][d_key] = sc
            sum_scaled += sc
        std_score = sum_scaled_to_standard_score(sum_scaled)
        band = interpret_standard_score(std_score)
        result['sum_of_scaled_scores'] = sum_scaled
        result['standard_score'] = std_score
        result['auto_standard_score'] = std_score
        result['interpretation'] = band['label']
        result['recommended_action'] = band['action']
        result['_result_key'] = band['result']
        return result

    User = get_user_model()
    staff_user = User.objects.filter(role='staff').first() or User.objects.filter(role='admin').first()
    admin_user = User.objects.filter(role='admin').first() or staff_user
    active_ay = AcademicYear.get_current()
    today = timezone.localdate()

    # ------------------------------------------------------------------
    # 1. SYNC CDC.current_enrollment WITH EXACT Child TABLE COUNT (0 mismatches)
    # ------------------------------------------------------------------
    for cdc in CDC.objects.all():
        actual_count = Child.objects.filter(
            cdc=cdc, academic_year=active_ay, current_status='enrolled'
        ).count()
        if cdc.current_enrollment != actual_count:
            cdc.current_enrollment = actual_count
            cdc.save(update_fields=['current_enrollment'])

    # ------------------------------------------------------------------
    # 2. COMPLETE MISSING ACCREDITATION REQUIREMENTS + FIX CONTRADICTORY REQUESTS
    # ------------------------------------------------------------------
    section_titles = {
        'basic': 'Basic Center Profile & Operating Schedule',
        'staff': 'Child Development Worker Qualifications & Training',
        'environment': 'Physical Learning Environment & Classroom Setup',
        'safety': 'Health, Sanitation & Child Safety Compliance',
        'curriculum': 'ECCD Curriculum & Daily Activity Plan',
        'documents': 'Barangay Resolution & Endorsement Documents',
    }

    # Ensure every CDC with an AccreditationRequest has all 6 PreOpeningRequirement sections
    for req in AccreditationRequest.objects.select_related('cdc', 'cdc__barangay').all():
        cdc = req.cdc
        brgy_name = cdc.barangay.name if cdc.barangay else 'Lucena City'
        for sec, sec_title in section_titles.items():
            po, created = PreOpeningRequirement.objects.get_or_create(
                cdc=cdc,
                section=sec,
                defaults={
                    'data': {
                        'center_name': cdc.name,
                        'barangay': brgy_name,
                        'address': cdc.address or f'Barangay {brgy_name}, Lucena City',
                        'contact_person': cdc.contact_person or 'Assigned CDW',
                        'contact_number': cdc.contact_number or '09171234567',
                        'operating_hours': cdc.operating_hours or '08:00 AM - 11:00 AM',
                        'capacity': str(cdc.max_capacity or 25),
                    },
                },
            )
            rel_path = po.evidence.name if po.evidence and po.evidence.name else f'compliance/preopening/2026/12/mov_{cdc.id}_{sec}.pdf'
            if not po.evidence or not po.evidence.name:
                po.evidence.name = rel_path
                po.save(update_fields=['evidence'])
            _ensure_pdf_on_disk(
                rel_path,
                title=f'{sec_title}',
                subtitle=f'{cdc.name} · Barangay {brgy_name}, Lucena City',
                lines=[
                    ('Center Name', cdc.name),
                    ('Barangay', brgy_name),
                    ('Address', cdc.address or f'Barangay {brgy_name}, Lucena City'),
                    ('Contact Person', cdc.contact_person or 'Assigned CDW'),
                    ('Operating Hours', cdc.operating_hours or '08:00 AM - 11:00 AM'),
                    ('Slot Capacity', f'{cdc.max_capacity or 25} children per session'),
                    ('MOV Section', sec_title),
                    ('Submission Date', '2026-11-15'),
                    ('Verification Status', 'Complete and verified for CSWDO Accreditation Review'),
                ],
            )

        # Ensure AuthorityDocument, ChildProtectionRecord, ParentSeminar exist for submitted/evaluated/forwarded/approved CDCs
        if req.status in ('submitted', 'under_evaluation', 'evaluated_by_staff', 'forwarded_to_admin', 'approved'):
            if not AuthorityDocument.objects.filter(cdc=cdc).exists():
                doc_rel = f'compliance/authority/2026/12/barangay_endorsement_cdc_{cdc.id}.pdf'
                _ensure_pdf_on_disk(
                    doc_rel,
                    title='Barangay Resolution & Authority to Operate Endorsement',
                    subtitle=f'{cdc.name} · Barangay {brgy_name}, Lucena City',
                    lines=[
                        ('Center Name', cdc.name),
                        ('Barangay', brgy_name),
                        ('Document Number', f'BRGY-END-2026-{cdc.id:03d}'),
                        ('Issued On', '2026-10-15'),
                        ('Status', 'Endorsed by Punong Barangay for CSWDO Accreditation'),
                    ],
                )
                AuthorityDocument.objects.create(
                    cdc=cdc,
                    document_type='authority_to_operate',
                    title=f'Barangay Endorsement & Authority to Operate — {cdc.name}',
                    document_number=f'BRGY-END-2026-{cdc.id:03d}',
                    issued_on=date(2026, 10, 15),
                    expires_on=date(2029, 10, 15),
                    file=doc_rel,
                    notes='Verified barangay resolution endorsing center operation and CSWDO accreditation.',
                    verified_by=staff_user,
                )
            if not ChildProtectionRecord.objects.filter(cdc=cdc).exists():
                ChildProtectionRecord.objects.create(
                    cdc=cdc,
                    review_date=date(2026, 11, 20),
                    written_policy_available=True,
                    staff_training_last_date=date(2026, 9, 12),
                    parent_orientation_last_date=date(2026, 11, 5),
                    case_opened=False,
                    case_status='none',
                    external_referral_agency='CSWDO Lucena City & Barangay Council for the Protection of Children (BCPC)',
                    notes='Written child safeguarding policy and authorized guardian pickup log verified.',
                    reviewed_by=staff_user,
                )
            if not ParentSeminar.objects.filter(cdc=cdc).exists():
                ParentSeminar.objects.create(
                    cdc=cdc,
                    seminar_title='Parent Effectiveness Service (PES) & ECCD Orientation',
                    date_conducted=date(2026, 10, 22),
                    time_conducted=time(9, 0),
                    venue=cdc.name,
                    facilitator=cdc.contact_person or 'CSWDO Social Worker',
                    participants_count=22,
                    topics='Positive discipline, child nutrition, early literacy, and home-center partnership.',
                    materials='CSWDO PES Modules & ECCD Parent Guidebook',
                    remarks='Conducted with Barangay Committee on Family and Children.',
                    status='completed',
                    recorded_by=cdc.assigned_cdw or staff_user,
                )

    # Ensure ALL existing PreOpeningRequirement, AuthorityDocument, PermitRecord files exist on disk!
    for po in PreOpeningRequirement.objects.select_related('cdc', 'cdc__barangay').all():
        brgy_name = po.cdc.barangay.name if po.cdc.barangay else 'Lucena City'
        sec_title = section_titles.get(po.section, po.section.title())
        rel_path = po.evidence.name if po.evidence and po.evidence.name else f'compliance/preopening/2026/12/mov_{po.cdc_id}_{po.section}.pdf'
        if not po.evidence or not po.evidence.name:
            po.evidence.name = rel_path
            po.save(update_fields=['evidence'])
        _ensure_pdf_on_disk(
            rel_path,
            title=sec_title,
            subtitle=f'{po.cdc.name} · Barangay {brgy_name}, Lucena City',
            lines=[
                ('Center Name', po.cdc.name),
                ('Barangay', brgy_name),
                ('MOV Category', sec_title),
                ('Prepared By', po.cdc.contact_person or 'Assigned CDW'),
                ('Status', 'Submitted and verified for CSWDO Accreditation'),
            ],
        )

    for ad in AuthorityDocument.objects.select_related('cdc', 'cdc__barangay').all():
        brgy_name = ad.cdc.barangay.name if ad.cdc.barangay else 'Lucena City'
        rel_path = ad.file.name if ad.file and ad.file.name else f'compliance/authority/2026/12/authority_{ad.id}.pdf'
        if not ad.file or not ad.file.name:
            ad.file.name = rel_path
            ad.save(update_fields=['file'])
        _ensure_pdf_on_disk(
            rel_path,
            title=ad.title or 'Authority to Operate Certificate',
            subtitle=f'{ad.cdc.name} · Barangay {brgy_name}, Lucena City',
            lines=[
                ('Center Name', ad.cdc.name),
                ('Document Number', ad.document_number or f'LUC-GTO-2026-{ad.id:03d}'),
                ('Issued On', str(ad.issued_on or date(2026, 9, 1))),
                ('Valid Until', str(ad.expires_on or date(2029, 9, 1))),
                ('Notes', ad.notes or 'Verified operating authorization issued by CSWDO Lucena City.'),
            ],
        )

    for pr in PermitRecord.objects.select_related('cdc', 'cdc__barangay').all():
        brgy_name = pr.cdc.barangay.name if pr.cdc.barangay else 'Lucena City'
        rel_path = pr.inspection_report_file.name if pr.inspection_report_file and pr.inspection_report_file.name else f'compliance/permits/2026/12/inspection_report_cdc_{pr.cdc_id}_{pr.id}.pdf'
        if not pr.inspection_report_file or not pr.inspection_report_file.name:
            pr.inspection_report_file.name = rel_path
            pr.save(update_fields=['inspection_report_file'])
        _ensure_pdf_on_disk(
            rel_path,
            title='CSWDO On-Site Safety & Facility Inspection Report',
            subtitle=f'{pr.cdc.name} · Barangay {brgy_name}, Lucena City',
            lines=[
                ('Center Name', pr.cdc.name),
                ('Permit Type', (pr.permit_type or 'initial').replace('_', ' ').title()),
                ('Permit Status', (pr.status or 'approved').replace('_', ' ').title()),
                ('Application Date', str(pr.application_date or date(2026, 9, 1))),
                ('Sanitation & Ventilation', 'Passed — Clean comfort room, handwashing sink, and cross-ventilation'),
                ('Fire & Child Safety', 'Passed — Fire extinguisher, first aid kit, and safe gate latches verified'),
                ('Inspector Remarks', pr.notes or 'Recommended for accreditation and permit issuance.'),
            ],
        )

    # Fix contradictory AccreditationRequest records (#31, #34, #35, #36)
    template_req = AccreditationRequest.objects.filter(status='approved').exclude(checklist_answers={}).first()
    template_answers = (template_req.checklist_answers or {}) if template_req else {}
    template_snapshot = (template_req.checklist_snapshot or {}) if template_req else {}

    # Delete duplicate 0/0 evaluated_by_staff request on Ibabang Iyam if forwarded_to_admin already exists
    ibabang = CDC.objects.filter(name__icontains='Ibabang Iyam').first()
    if ibabang:
        dup_zero = AccreditationRequest.objects.filter(
            cdc=ibabang, status='evaluated_by_staff', total_score=0
        )
        if AccreditationRequest.objects.filter(cdc=ibabang, status='forwarded_to_admin').exists():
            dup_zero.delete()
        fwd = AccreditationRequest.objects.filter(cdc=ibabang, status='forwarded_to_admin').first()
        if fwd and template_answers and fwd.percentage == 100.0:
            ans, sc, mx, pct = _build_checklist_answers_for_target(
                template_answers, 186, 'Minor facility signage recommended for completion during next visit.'
            )
            fwd.checklist_answers = ans
            fwd.checklist_snapshot = fwd.checklist_snapshot or template_snapshot
            fwd.total_score = sc
            fwd.max_score = mx
            fwd.percentage = pct
            fwd.eligibility_result = 'Eligible for Accreditation'
            fwd.staff_evaluator = fwd.staff_evaluator or staff_user
            fwd.staff_evaluated_at = fwd.staff_evaluated_at or timezone.now()
            fwd.staff_remarks = 'All required MOV documents verified. Center passed 7-Area ECCD evaluation (88.6%) and is recommended for CSWDO Admin approval.'
            fwd.save()

    # Give any evaluated / not_yet_eligible / rejected request with 0 score a realistic failing evaluation
    for req in AccreditationRequest.objects.filter(
        status__in=['evaluated_by_staff', 'not_yet_eligible', 'rejected'],
        total_score=0,
    ):
        if not template_answers:
            continue
        target_pts = 132 if req.status == 'not_yet_eligible' else (122 if req.status == 'rejected' else 168)
        ans, sc, mx, pct = _build_checklist_answers_for_target(
            template_answers, target_pts, 'Needs compliance before re-evaluation (learning materials & safety signage incomplete).'
        )
        req.checklist_answers = ans
        req.checklist_snapshot = req.checklist_snapshot or template_snapshot
        req.total_score = sc
        req.max_score = mx
        req.percentage = pct
        req.eligibility_result = 'Eligible for Accreditation' if pct >= 75 else 'Not Yet Eligible'
        req.staff_evaluator = req.staff_evaluator or staff_user
        req.staff_evaluated_at = req.staff_evaluated_at or timezone.now()
        if req.status == 'not_yet_eligible':
            req.staff_remarks = f'Center scored {pct}% (below 75% passing threshold). Please complete outdoor play safety barriers and updated learning corners before re-assessment.'
        elif req.status == 'rejected':
            req.staff_remarks = f'Center scored {pct}% during renewal inspection. Returned for corrective action on sanitation and child record documentation.'
            req.admin_approver = req.admin_approver or admin_user
            req.admin_remarks = 'Accreditation renewal deferred pending completion of physical safety and documentation gaps.'
        req.save()

    # ------------------------------------------------------------------
    # 3. SEED 2ND (MID-YEAR) & 3RD (POST-TEST) ECCD ASSESSMENTS
    # ------------------------------------------------------------------
    # First ensure Cotta CDC (main demo account) has at least 8 assessed children so Progress Matrix looks rich!
    cotta = CDC.objects.filter(name__icontains='Cotta').first()
    base_assessment = SpecialNeedsAssessment.objects.filter(assessment_type='first', status='submitted').first()
    if cotta and base_assessment:
        cotta_children = list(Child.objects.filter(cdc=cotta, academic_year=active_ay, current_status='enrolled').order_by('id')[:8])
        for idx, ch in enumerate(cotta_children):
            if not SpecialNeedsAssessment.objects.filter(child=ch, assessment_type='first').exists():
                cl = {}
                for d_key, items in (base_assessment.checklist or {}).items():
                    if isinstance(items, dict):
                        cl[d_key] = {k: (i % 5 != 0 if idx % 3 == 0 else i % 4 != 0) for i, k in enumerate(items.keys())}
                scores = compute_eccd_domain_scores(cl, child=ch, assessment_date=date(2026, 7, 15))
                SpecialNeedsAssessment.objects.create(
                    child=ch,
                    cdc=cotta,
                    assessment_type='first',
                    status='submitted',
                    assessment_date=date(2026, 7, 15),
                    examiner_name=cotta.contact_person or 'Maria Elena Bautista',
                    place_administered=cotta.name,
                    checklist=cl,
                    domain_scores=scores,
                    result=scores.pop('_result_key', 'no_concern'),
                    remarks='1st Assessment (Pre-Test) completed at start of school year. Baseline skills recorded across all 7 ECCD domains.',
                    assessed_by=cotta.assigned_cdw or staff_user,
                    submitted_on=timezone.now(),
                )

    # Now add 2nd (Mid-Year) and 3rd (Post-Test) assessments showing real developmental progress!
    first_assessments = list(
        SpecialNeedsAssessment.objects.select_related('child', 'cdc')
        .filter(assessment_type='first', status='submitted')
        .order_by('id')
    )
    for idx, fa in enumerate(first_assessments):
        # Give ~80% a 2nd assessment, and ~55% a 3rd assessment (so the matrix shows realistic mix: Complete, 2/3, 1/3!)
        if idx % 5 == 4:
            continue
        if not SpecialNeedsAssessment.objects.filter(child=fa.child, assessment_type='second').exists():
            cl2 = {}
            for d_key, items in (fa.checklist or {}).items():
                if isinstance(items, dict):
                    flipped = False
                    new_d = {}
                    for k, v in items.items():
                        if not v and not flipped:
                            new_d[k] = True
                            flipped = True
                        else:
                            new_d[k] = bool(v)
                    cl2[d_key] = new_d
            scores2 = compute_eccd_domain_scores(cl2, child=fa.child, assessment_date=date(2026, 10, 15))
            SpecialNeedsAssessment.objects.create(
                child=fa.child,
                cdc=fa.cdc,
                assessment_type='second',
                status='submitted',
                assessment_date=date(2026, 10, 15),
                examiner_name=fa.examiner_name or fa.cdc.contact_person or 'Assigned CDW',
                place_administered=fa.place_administered or fa.cdc.name,
                checklist=cl2,
                domain_scores=scores2,
                result=scores2.pop('_result_key', 'no_concern'),
                remarks='2nd Assessment (Mid-Year) shows steady improvement in Fine Motor, Self-Help, and Expressive Language milestones.',
                assessed_by=fa.assessed_by or fa.cdc.assigned_cdw or staff_user,
                submitted_on=timezone.now(),
            )

        if idx % 5 in (0, 1, 2):
            if not SpecialNeedsAssessment.objects.filter(child=fa.child, assessment_type='third').exists():
                cl3 = {}
                for d_key, items in (fa.checklist or {}).items():
                    if isinstance(items, dict):
                        flips = 0
                        new_d = {}
                        for k, v in items.items():
                            if not v and flips < 2:
                                new_d[k] = True
                                flips += 1
                            else:
                                new_d[k] = bool(v)
                        cl3[d_key] = new_d
                scores3 = compute_eccd_domain_scores(cl3, child=fa.child, assessment_date=date(2026, 12, 5))
                SpecialNeedsAssessment.objects.create(
                    child=fa.child,
                    cdc=fa.cdc,
                    assessment_type='third',
                    status='submitted',
                    assessment_date=date(2026, 12, 5),
                    examiner_name=fa.examiner_name or fa.cdc.contact_person or 'Assigned CDW',
                    place_administered=fa.place_administered or fa.cdc.name,
                    checklist=cl3,
                    domain_scores=scores3,
                    result=scores3.pop('_result_key', 'no_concern'),
                    remarks='3rd Assessment (Post-Test) confirms age-appropriate readiness across all 7 ECCD domains for Kindergarten transition.',
                    assessed_by=fa.assessed_by or fa.cdc.assigned_cdw or staff_user,
                    submitted_on=timezone.now(),
                )

    # ------------------------------------------------------------------
    # 4. SEED ChildHealthRecord CHECKUPS FOR ALL ENROLLED CHILDREN
    # ------------------------------------------------------------------
    existing_health_child_ids = set(ChildHealthRecord.objects.values_list('child_id', flat=True))
    enrolled_children = Child.objects.select_related('cdc').filter(
        academic_year=active_ay, current_status='enrolled'
    )
    new_health_records = []
    for ch in enrolled_children:
        if ch.id in existing_health_child_ids:
            continue
        nut_status = ch.nutritional_status or 'normal'
        new_health_records.append(
            ChildHealthRecord(
                cdc=ch.cdc,
                child=ch,
                screening_date=date(2026, 10, 10),
                checkup_type='routine_checkup',
                conducted_by='barangay_health_worker',
                conducted_by_name='Barangay Health Station Midwife / Nurse',
                immunization_status=ch.immunization_status or 'complete',
                height=ch.height or Decimal('98.5'),
                weight=ch.weight or Decimal('15.2'),
                nutritional_status=nut_status,
                health_findings='Routine daycare anthropometric and general physical checkup completed. Child is active and alert.',
                symptoms_observed='None',
                medicine_given='Vitamin A capsule (200,000 IU) & deworming tablet per DOH schedule',
                advice_given='Maintain balanced daily meals, proper handwashing, and regular hydration.',
                vision_screening_result='normal',
                hearing_screening_result='normal',
                oral_health_result='normal',
                follow_up_needed=nut_status in ('underweight', 'severely_underweight', 'stunted'),
                follow_up_instruction='Monitor monthly weight gain under Supplemental Feeding Program.' if nut_status in ('underweight', 'severely_underweight', 'stunted') else 'Next scheduled routine checkup in 3 months.',
                status='submitted',
                review_remarks='Verified during quarterly CSWDO-CHO health monitoring.',
                recorded_by=ch.cdc.assigned_cdw or staff_user,
            )
        )
    if new_health_records:
        ChildHealthRecord.objects.bulk_create(new_health_records)


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0074_seed_3yr_historical_reports'),
    ]

    operations = [
        migrations.RunPython(fix_realistic_demo_data, noop_reverse),
    ]
