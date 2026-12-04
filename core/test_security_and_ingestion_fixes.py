import math
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from core.models import AcademicYear, Barangay, CDC, Child, User
from core.services.data_integration_service import DataIntegrationService


class SecurityAndIngestionHardeningTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.ay = AcademicYear.get_current()
        self.barangay = Barangay.objects.create(name='Test Barangay', population_children_3_4=40)
        self.cdw_a = User.objects.create_user(username='cdw_sec_a', password='StrongPassword!2026', role='cdw')
        self.cdw_b = User.objects.create_user(username='cdw_sec_b', password='StrongPassword!2026', role='cdw')
        self.cho = User.objects.create_user(username='cho_sec', password='StrongPassword!2026', role='cho')
        self.planning = User.objects.create_user(username='plan_sec', password='StrongPassword!2026', role='planning')
        self.admin = User.objects.create_user(username='admin_sec', password='StrongPassword!2026', role='admin')

        self.cdc_a = CDC.objects.create(
            name='Center A', barangay=self.barangay, assigned_cdw=self.cdw_a,
            latitude=13.94, longitude=121.61, max_capacity=30, current_enrollment=0,
            accreditation_status='pending',
        )
        self.cdc_b = CDC.objects.create(
            name='Center B', barangay=self.barangay, assigned_cdw=self.cdw_b,
            latitude=13.95, longitude=121.62, max_capacity=30, current_enrollment=0,
            accreditation_status='expired',
        )

    def test_academic_year_writes_blocked_for_non_managers(self):
        for user in (self.cdw_a, self.cho, self.planning):
            self.client.force_authenticate(user)
            res = self.client.post('/api/academic-years/', {'name': '2030-2031', 'start_year': 2030, 'end_year': 2031})
            self.assertEqual(res.status_code, 403)

    def test_population_metrics_and_enrollment_are_read_only(self):
        self.client.force_authenticate(self.cho)
        self.assertEqual(self.client.post('/api/integration/population-metrics/', {}).status_code, 405)
        self.assertEqual(self.client.post('/api/integration/enrollment/', {}).status_code, 405)

    def test_cdc_custom_actions_enforce_cdw_isolation(self):
        self.client.force_authenticate(self.cdw_a)
        pending = self.client.get('/api/cdcs/pending_accreditation/')
        self.assertEqual(pending.status_code, 200)
        ids = {row['id'] for row in pending.data}
        self.assertEqual(ids, {self.cdc_a.id})

        expired = self.client.get('/api/cdcs/expired_licenses/')
        self.assertEqual(expired.status_code, 200)
        self.assertEqual(expired.data, [])

    def test_curriculum_plans_hidden_from_cho_and_planning(self):
        for user in (self.cho, self.planning):
            self.client.force_authenticate(user)
            res = self.client.get('/api/curriculum-plans/')
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.data, [])

    def test_unsafe_html_and_svg_report_uploads_are_rejected(self):
        self.client.force_authenticate(self.admin)
        for filename, content_type in [('evil.html', 'text/html'), ('evil.svg', 'image/svg+xml')]:
            bad_file = SimpleUploadedFile(filename, b'<script>alert(1)</script>', content_type=content_type)
            res = self.client.post(
                '/api/reports/',
                {
                    'cdc': self.cdc_a.id,
                    'report_type': 'monthly_accomplishment',
                    'period_type': 'monthly',
                    'year': 2026,
                    'month': 1,
                    'attachment': bad_file,
                },
                format='multipart',
            )
            self.assertEqual(res.status_code, 400)

    def test_public_map_handles_invalid_academic_year_gracefully(self):
        self.client.force_authenticate(None)
        res = self.client.get('/api/public-map/?academic_year=not-an-int')
        self.assertEqual(res.status_code, 200)

    def test_data_integration_nan_boolean_and_gender_handling(self):
        self.assertFalse(DataIntegrationService._to_bool(float('nan')))
        self.assertFalse(DataIntegrationService._to_bool(None))
        self.assertTrue(DataIntegrationService._to_bool('yes'))

        agg = DataIntegrationService._aggregate_by_barangay([
            {
                'barangay': 'Test Barangay',
                'age': 3,
                'gender': float('nan'),
                'single_parent': float('nan'),
                'disability': float('nan'),
                'working': float('nan'),
                'enrolled': float('nan'),
            }
        ], academic_year=self.ay)
        self.assertIn('Test Barangay', agg)
        row = agg['Test Barangay']
        self.assertEqual(row['single_parent_households'], 0)
        self.assertEqual(row['children_with_disabilities'], 0)
        self.assertEqual(row['working_children'], 0)
        self.assertEqual(row['enrolled'], 0)
        self.assertEqual(row['not_enrolled'], 1)
