import json
import tempfile
from unittest.mock import patch

from django.core.files.storage import FileSystemStorage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from core.accreditation_checklist import get_accreditation_checklist
from core.models import (
    AccreditationRequest,
    Barangay,
    CDC,
    CDCRegistrationRequest,
    ESSENTIAL_ELEMENTS_TEMPLATE,
    PreOpeningRequirement,
    User,
)
from core.services.preopening_service import SECTIONS


class BarangayRegistrationAndECCDTests(TestCase):
    def setUp(self):
        self.brgy_a = Barangay.objects.create(name='Cotta', population_children_3_4=120)
        self.brgy_b = Barangay.objects.create(name='Dalahican', population_children_3_4=150)

        self.admin = User.objects.create_user(username='admin_eccd', password='Password123!', role='admin')
        self.staff = User.objects.create_user(username='staff_eccd', password='Password123!', role='staff')
        self.cdw_free = User.objects.create_user(username='cdw_free', password='Password123!', role='cdw')
        self.brgy_user_a = User.objects.create_user(
            username='brgy_cotta_test', password='Password123!', role='barangay', barangay=self.brgy_a,
        )
        self.brgy_user_b = User.objects.create_user(
            username='brgy_dalahican_test', password='Password123!', role='barangay', barangay=self.brgy_b,
        )

        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        storage = FileSystemStorage(location=self.temp.name)
        for field_name in ('endorsement_file', 'facility_photo', 'additional_document'):
            p = patch.object(CDCRegistrationRequest._meta.get_field(field_name), 'storage', storage)
            p.start()
            self.addCleanup(p.stop)
        p_pre = patch.object(PreOpeningRequirement._meta.get_field('evidence'), 'storage', storage)
        p_pre.start()
        self.addCleanup(p_pre.stop)

        self.client = APIClient()

    def test_barangay_role_privacy_and_end_to_end_cdc_registration_workflow(self):
        # 1. Barangay user cannot access child PII or office analytics
        self.client.force_authenticate(self.brgy_user_a)
        self.assertEqual(self.client.get('/api/children/').status_code, 403)
        self.assertEqual(self.client.get('/api/child-health-records/').status_code, 403)
        self.assertEqual(self.client.get('/api/benchmarks/').status_code, 403)

        # 2. Barangay submits Appendix A + 10-item Appendix B + endorsement PDF
        elements = {row['id']: {'answer': 'yes', 'remarks': 'Ready'} for row in ESSENTIAL_ELEMENTS_TEMPLATE}
        create_res = self.client.post(
            '/api/cdc-registrations/',
            {
                'cdc_name': 'Cotta Purok 9 Public CDC',
                'cdc_type': 'public',
                'public_subtype': 'barangay',
                'address': 'Purok 9, Cotta, Lucena City',
                'programs_offered': json.dumps(['toddlers', 'prek1', 'prek2']),
                'barangay_captain_name': 'Hon. Roberto Mendoza',
                'proposed_cdw_name': 'Maria Santos',
                'max_capacity': '30',
                'essential_elements': json.dumps(elements),
                'endorsement_file': SimpleUploadedFile('endorsement.pdf', b'%PDF-1.4 endorsement', content_type='application/pdf'),
                'facility_photo': SimpleUploadedFile('facility.pdf', b'%PDF-1.4 facility', content_type='application/pdf'),
            },
            format='multipart',
        )
        self.assertEqual(create_res.status_code, 201, create_res.data)
        reg_id = create_res.data['id']
        self.assertEqual(create_res.data['barangay'], self.brgy_a.id)
        self.assertEqual(create_res.data['essential_elements_summary']['yes_count'], 10)

        # Other barangay cannot see Cotta's registration
        self.client.force_authenticate(self.brgy_user_b)
        self.assertEqual(self.client.get('/api/cdc-registrations/').data, [])

        # 3. Staff previews uploaded file inline, returns for revision, then Barangay resubmits
        self.client.force_authenticate(self.staff)
        file_res = self.client.get(f'/api/cdc-registrations/{reg_id}/file/endorsement/?inline=1')
        self.assertEqual(file_res.status_code, 200)
        self.assertIn('inline', file_res['Content-Disposition'])
        file_res.close()

        rev_res = self.client.post(
            f'/api/cdc-registrations/{reg_id}/needs-revision/',
            {'remarks': 'Add contact number.'},
            format='json',
        )
        self.assertEqual(rev_res.status_code, 200)
        self.assertEqual(rev_res.data['status'], 'needs_revision')

        self.client.force_authenticate(self.brgy_user_a)
        resub_res = self.client.post(
            f'/api/cdc-registrations/{reg_id}/resubmit/',
            {'barangay_remarks': 'Contact number updated.'},
            format='json',
        )
        self.assertEqual(resub_res.status_code, 200)
        self.assertEqual(resub_res.data['status'], 'pending_review')

        # 4. Staff verifies and forwards to Admin
        self.client.force_authenticate(self.staff)
        ver_res = self.client.post(
            f'/api/cdc-registrations/{reg_id}/staff-verify/',
            {'remarks': 'Appendix A & B verified.'},
            format='json',
        )
        self.assertEqual(ver_res.status_code, 200)
        self.assertEqual(ver_res.data['status'], 'verified_by_staff')

        # 5. Admin approves and assigns CDW -> official CDC is automatically created
        self.client.force_authenticate(self.admin)
        app_res = self.client.post(
            f'/api/cdc-registrations/{reg_id}/admin-decision/',
            {'decision': 'approved', 'remarks': 'Approved for registration.', 'assigned_cdw': self.cdw_free.id},
            format='json',
        )
        self.assertEqual(app_res.status_code, 200, app_res.data)
        self.assertEqual(app_res.data['status'], 'approved')
        cdc = CDC.objects.get(pk=app_res.data['approved_cdc'])
        self.assertEqual(cdc.name, 'Cotta Purok 9 Public CDC')
        self.assertEqual(cdc.assigned_cdw_id, self.cdw_free.id)
        self.assertTrue(cdc.registration_number.startswith('REG-LCN-'))

    def test_recognition_levels_assign_official_3_4_5_year_validity_and_expose_table2(self):
        cdc = CDC.objects.create(
            name='Cotta Center',
            barangay=self.brgy_a,
            assigned_cdw=self.cdw_free,
            latitude=13.93,
            longitude=121.61,
            max_capacity=30,
        )
        checklist = get_accreditation_checklist()
        answers = {item['id']: {'compliance': 'yes'} for sec in checklist['sections'] for item in sec['items']}
        req = AccreditationRequest.objects.create(
            cdc=cdc,
            requested_by=self.cdw_free,
            status='forwarded_to_admin',
            checklist_snapshot=checklist,
            checklist_answers=answers,
        )
        self.client.force_authenticate(self.admin)
        res = self.client.post(
            f'/api/accreditation-requests/{req.id}/admin-decision/',
            {'decision': 'approved', 'remarks': 'Level 3 conferred.'},
            format='json',
        )
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['validity_years'], 5)
        self.assertEqual(res.data['recognition_level_short'], 'Level 3')
        self.assertEqual(len(res.data['area_results']), 7)
        cdc.refresh_from_db()
        self.assertEqual(cdc.recognition_level, 'Level 3')
        self.assertEqual(cdc.license_expiry_date.year - cdc.accreditation_date.year, 5)

        # Barangay Official of Cotta can read Table 2 evaluation results for Cotta's CDC
        self.client.force_authenticate(self.brgy_user_a)
        brgy_res = self.client.get('/api/accreditation-requests/')
        self.assertEqual(brgy_res.status_code, 200)
        self.assertEqual(len(brgy_res.data), 1)
        self.assertEqual(len(brgy_res.data[0]['area_results']), 7)

    def test_admin_one_click_cdw_creation_during_registration_approval_and_direct_create(self):
        # 1. Barangay registration approved with create_cdw_account creates CDW atomically with role='cdw'
        reg = CDCRegistrationRequest.objects.create(
            submitted_by=self.brgy_user_a,
            barangay=self.brgy_a,
            cdc_name='Cotta Annex One-Click CDC',
            cdc_type='public',
            address='Purok 8, Cotta, Lucena City',
            barangay_captain_name='Hon. Roberto Mendoza',
            proposed_cdw_name='Liza Mendoza',
            proposed_cdw_email='liza.mendoza@lucena.gov.ph',
            status='verified_by_staff',
        )
        self.client.force_authenticate(self.admin)
        res = self.client.post(
            f'/api/cdc-registrations/{reg.id}/admin-decision/',
            {
                'decision': 'approved',
                'remarks': 'Approved with automatic CDW onboarding.',
                'create_cdw_account': {
                    'username': 'cdw_cotta_annex',
                    'email': 'liza.mendoza@lucena.gov.ph',
                    'first_name': 'Liza',
                    'last_name': 'Mendoza',
                    'password': 'Cdw@Strong2026',
                    'role': 'admin',  # Attempted privilege escalation must be ignored -> always 'cdw'!
                },
            },
            format='json',
        )
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data['created_cdw_account']['username'], 'cdw_cotta_annex')
        self.assertEqual(res.data['created_cdw_account']['role'], 'cdw')
        new_cdw = User.objects.get(username='cdw_cotta_annex')
        self.assertEqual(new_cdw.role, 'cdw')
        new_cdc = CDC.objects.get(pk=res.data['approved_cdc'])
        self.assertEqual(new_cdc.assigned_cdw_id, new_cdw.id)

        # 2. Direct Admin CDC creation with create_cdw_account also works atomically
        direct_res = self.client.post(
            '/api/cdcs/',
            {
                'name': 'Direct Registered CDC',
                'barangay': self.brgy_b.id,
                'address': 'Dalahican, Lucena City',
                'latitude': 13.915,
                'longitude': 121.622,
                'max_capacity': 30,
                'capacity_per_session': 30,
                'sessions_per_day': 1,
                'create_cdw_account': {
                    'username': 'cdw_direct_dalahican',
                    'email': 'direct@lucena.gov.ph',
                    'first_name': 'Ana',
                    'last_name': 'Reyes',
                    'password': 'Cdw@Strong2026',
                },
            },
            format='json',
        )
        self.assertEqual(direct_res.status_code, 201, direct_res.data)
        self.assertEqual(direct_res.data['created_cdw_account']['username'], 'cdw_direct_dalahican')
        direct_cdw = User.objects.get(username='cdw_direct_dalahican')
        self.assertEqual(direct_cdw.role, 'cdw')
        self.assertEqual(direct_res.data['assigned_cdw'], direct_cdw.id)
