from datetime import timedelta
import json
import os
import tempfile

from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from core.accreditation_checklist import get_accreditation_checklist
from core.models import (
    AcademicYear,
    AccreditationRequest,
    AuthorityDocument,
    Barangay,
    CDC,
    CDCPopulationBasis,
    Child,
    ChildTransfer,
    PopulationDataRequest,
    PopulationDataSubmission,
    PopulationMembership,
    PreOpeningRequirement,
    Report,
    User,
)
from core.services.preopening_service import SECTIONS


class DeployedFlowFixesTests(TestCase):
    def setUp(self):
        self.year = AcademicYear.get_current()
        self.admin = User.objects.create_user(username='fix_admin', password='pw', role='admin')
        self.staff = User.objects.create_user(username='fix_staff', password='pw', role='staff')
        self.cho = User.objects.create_user(username='fix_cho', password='pw', role='cho')
        self.planning = User.objects.create_user(username='fix_planning', password='pw', role='planning')
        self.cdw_a = User.objects.create_user(username='fix_cdw_a', password='pw', role='cdw')
        self.cdw_b = User.objects.create_user(username='fix_cdw_b', password='pw', role='cdw')
        self.brgy_a = Barangay.objects.create(name='Barangay A', population_children_3_4=20)
        self.brgy_b = Barangay.objects.create(name='Barangay B', population_children_3_4=20)
        expiry = timezone.localdate() + timedelta(days=180)
        self.cdc_a = CDC.objects.create(
            name='Center A', barangay=self.brgy_a, assigned_cdw=self.cdw_a,
            latitude=13.9, longitude=121.6, max_capacity=20,
            is_accredited=True, accreditation_status='accredited',
            license_number='FIX-LIC-A', license_expiry_date=expiry,
        )
        self.cdc_b = CDC.objects.create(
            name='Center B', barangay=self.brgy_b, assigned_cdw=self.cdw_b,
            latitude=13.91, longitude=121.61, max_capacity=20,
            is_accredited=True, accreditation_status='accredited',
            license_number='FIX-LIC-B', license_expiry_date=expiry,
        )
        self.client = APIClient()

    def test_jwt_access_token_lifetime_is_extended(self):
        self.assertGreaterEqual(settings.SIMPLE_JWT['ACCESS_TOKEN_LIFETIME'], timedelta(minutes=60))

    def test_missing_ephemeral_pdfs_and_csvs_regenerate_cleanly(self):
        # 1. Pre-opening evidence missing from disk should return 200 PDF, never 500
        req = PreOpeningRequirement.objects.create(
            cdc=self.cdc_a,
            section='documents',
            data={'inventory': 'Barangay resolution', 'pending': 'None'},
        )
        req.evidence.name = 'preopening/2026/12/missing_evidence.pdf'
        req.save(update_fields=['evidence'])
        self.client.force_authenticate(self.cdw_a)
        resp = self.client.get(f'/api/cdcs/{self.cdc_a.pk}/pre-opening/documents/')
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.content.startswith(b'%PDF'))

        # 2. AuthorityDocument PDF missing from disk regenerates cleanly via private_media
        doc = AuthorityDocument.objects.create(
            cdc=self.cdc_a, document_type='authority_to_operate',
            title='Grant to Operate', document_number='FIX-GTO-001',
        )
        doc.file.name = 'authority_docs/missing_grant.pdf'
        doc.save(update_fields=['file'])
        self.client.force_authenticate(self.admin)
        resp = self.client.get(f'/media/{doc.file.name}')
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.content.startswith(b'%PDF'))

        # 3. PopulationDataSubmission CSV missing from disk regenerates cleanly
        sub = PopulationDataSubmission.objects.create(
            submitted_by=self.cho, academic_year=self.year, title='City Census',
            status='current_basis', data_payload={'rows': [{'name': 'Ana', 'age': 3, 'barangay': 'Barangay A'}]},
        )
        sub.data_file.name = 'population_data/missing_census.csv'
        sub.save(update_fields=['data_file'])
        resp = self.client.get(f'/media/{sub.data_file.name}')
        self.assertEqual(resp.status_code, 200)
        self.assertIn(b'name,age,barangay', resp.content)

    def test_cross_barangay_child_transfer_succeeds_and_updates_barangay(self):
        source = PopulationDataSubmission.objects.create(
            title='Basis', submitted_by=self.cho, academic_year=self.year, status='current_basis',
        )
        CDCPopulationBasis.objects.create(cdc=self.cdc_a, academic_year=self.year, submission=source, applied_by=self.cdw_a)
        CDCPopulationBasis.objects.create(cdc=self.cdc_b, academic_year=self.year, submission=source, applied_by=self.cdw_b)
        child = Child.objects.create(
            name='Cross Barangay Learner', age=3, sex='female',
            cdc=self.cdc_a, barangay=self.brgy_a, academic_year=self.year,
            current_status='enrolled', guardian_name='Maria Santos', contact_number='09171234567',
        )
        PopulationMembership.objects.create(submission=source, child=child)
        self.cdc_a.current_enrollment = 1
        self.cdc_a.save(update_fields=['current_enrollment'])

        # Receiving CDW in Barangay B requests transfer of child from Barangay A
        self.client.force_authenticate(self.cdw_b)
        req_resp = self.client.post('/api/children/transfers/', {'child_id': child.pk, 'cdc': self.cdc_b.pk}, format='json')
        self.assertEqual(req_resp.status_code, 201, req_resp.data)

        # Source CDW in Barangay A approves transfer
        self.client.force_authenticate(self.cdw_a)
        rev_resp = self.client.post(f"/api/children/transfers/{req_resp.data['id']}/review/", {'decision': 'approved'}, format='json')
        self.assertEqual(rev_resp.status_code, 200, rev_resp.data)

        child.refresh_from_db()
        self.cdc_a.refresh_from_db()
        self.cdc_b.refresh_from_db()
        self.assertEqual(child.cdc_id, self.cdc_b.pk)
        self.assertEqual(child.barangay_id, self.brgy_b.pk)
        self.assertEqual(self.cdc_a.current_enrollment, 0)
        self.assertEqual(self.cdc_b.current_enrollment, 1)

    def test_admin_population_rejection_allows_cho_resubmission(self):
        today = timezone.localdate()
        self.client.force_authenticate(self.admin)
        req = PopulationDataRequest.objects.create(
            title='Q4 Census', purpose='Verify counts', academic_year=self.year,
            period_start=today - timedelta(days=10), period_end=today,
            due_date=today + timedelta(days=7), assigned_to=self.cho, created_by=self.admin,
            status='completed',
        )
        sub = PopulationDataSubmission.objects.create(
            data_request=req, submitted_by=self.cho, academic_year=self.year,
            title='Q4 Census File', status='sent_to_cswdo',
        )
        rej = self.client.post(f'/api/population-data/{sub.pk}/reject_population_data/', {'remarks': 'Fix ages.'}, format='json')
        self.assertEqual(rej.status_code, 200, rej.data)
        req.refresh_from_db()
        sub.refresh_from_db()
        self.assertEqual(sub.status, 'rejected_by_admin')
        self.assertEqual(req.status, 'needs_revision')

        # CHO can now resubmit a corrected CSV without deadlock
        self.client.force_authenticate(self.cho)
        csv_file = SimpleUploadedFile('fixed.csv', b'child_full_name,date_of_birth,sex,barangay,guardian_name\nAna,2023-01-01,Female,Barangay A,Maria\n', content_type='text/csv')
        resub = self.client.post(f'/api/population-requests/{req.pk}/submit/', {'data_file': csv_file}, format='multipart')
        self.assertEqual(resub.status_code, 200, resub.data)
        req.refresh_from_db()
        sub.refresh_from_db()
        self.assertEqual(req.status, 'under_review')
        self.assertEqual(sub.status, 'revised_by_cho')

    def test_accreditation_resubmit_and_renewal_rejection_preserves_active_grant(self):
        # Returned request blocks duplicate creation and allows CDW resubmit
        acc_req = AccreditationRequest.objects.create(
            cdc=self.cdc_a, requested_by=self.cdw_a, status='needs_revision',
            staff_remarks='Clarify room measurement.', checklist_snapshot=get_accreditation_checklist(),
        )
        self.client.force_authenticate(self.cdw_a)
        dup = self.client.post('/api/accreditation-requests/', {'cdc': self.cdc_a.pk}, format='json')
        self.assertEqual(dup.status_code, 400)

        resub = self.client.post(f'/api/accreditation-requests/{acc_req.pk}/resubmit/', {'remarks': 'Updated measurements.'}, format='json')
        self.assertEqual(resub.status_code, 200, resub.data)
        acc_req.refresh_from_db()
        self.assertEqual(acc_req.status, 'pending_review')

        # Rejecting a renewal request must NOT revoke an active unexpired Grant to Operate
        acc_req.status = 'forwarded_to_admin'
        acc_req.save(update_fields=['status'])
        self.client.force_authenticate(self.admin)
        dec = self.client.post(
            f'/api/accreditation-requests/{acc_req.pk}/admin-decision/',
            {'decision': 'rejected', 'remarks': 'Wait until handrail repair completes.'},
            format='json',
        )
        self.assertEqual(dec.status_code, 200, dec.data)
        self.cdc_a.refresh_from_db()
        self.assertTrue(self.cdc_a.is_accredited)
        self.assertEqual(self.cdc_a.accreditation_status, 'accredited')

    def test_national_benchmark_restricted_to_cswdo_managers(self):
        for allowed in (self.admin, self.staff):
            self.client.force_authenticate(allowed)
            resp = self.client.get('/api/benchmarks/')
            self.assertEqual(resp.status_code, 200, f'{allowed.role} should access /api/benchmarks/')

        for blocked in (self.cdw_a, self.cho, self.planning):
            self.client.force_authenticate(blocked)
            resp = self.client.get('/api/benchmarks/')
            self.assertEqual(resp.status_code, 403, f'{blocked.role} should be blocked from /api/benchmarks/')
