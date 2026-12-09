"""Regression coverage for workflow integrity and compatibility of saved records."""
from datetime import date, datetime, timedelta, timezone as dt_timezone
from unittest.mock import patch
from unittest import skipUnless
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, TransactionTestCase
from django.db import connection, close_old_connections
from django.utils import timezone
from rest_framework.test import APIClient

from core.accreditation_checklist import get_accreditation_checklist
from core.models import (AcademicYear, AccreditationRequest, AuthorityDocument, Barangay, CDC,
                         Child, PermitRecord, PopulationDataSubmission, PreOpeningRequirement,
                         Report, SafetyIncident, SpecialNeedsAssessment, User)
from core.services.preopening_service import SECTIONS
from core.services.report_policy_service import report_deadline, submission_date
from core.services.population_analytics_service import PopulationAnalyticsService
from core.services.assessment_scoring_service import score_assessment
from core.services.analytics_service import compute_performance_score
from core.services.special_needs_summary import DOMAINS
from core.test_special_needs_summary import full_checklist


class HardeningTests(TestCase):
    def setUp(self):
        self.users = {role: User.objects.create_user(username='hardening_' + role, role=role)
                      for role in ['admin', 'staff', 'cdw', 'cho', 'planning']}
        self.barangay = Barangay.objects.create(name='Barangay 1', population_children_3_4=20)
        self.cdc = CDC.objects.create(name='Hardening CDC', barangay=self.barangay,
            assigned_cdw=self.users['cdw'], latitude=0, longitude=0, max_capacity=30)
        self.year = AcademicYear.get_current()
        self.client = APIClient()

    def login(self, role):
        self.client.force_authenticate(self.users[role])

    def grant(self):
        self.cdc.is_accredited = True
        self.cdc.accreditation_status = 'accredited'
        self.cdc.license_number = 'HARDENING-1'
        self.cdc.license_expiry_date = timezone.localdate() + timedelta(days=100)
        self.cdc.save()

    def prepare(self):
        for section in SECTIONS:
            sample_data = {}
            for field in section['fields']:
                if field['kind'] == 'checkbox_group':
                    sample_data[field['key']] = [field['options'][0]]
                elif field['kind'] == 'number':
                    sample_data[field['key']] = '30'
                elif field['kind'] == 'date':
                    sample_data[field['key']] = '2026-01-15'
                elif field['kind'] == 'select':
                    sample_data[field['key']] = field['options'][0]
                else:
                    sample_data[field['key']] = 'Prepared'
            PreOpeningRequirement.objects.create(
                cdc=self.cdc,
                section=section['key'],
                data=sample_data,
                evidence=f"{section['key']}_preparation.pdf",
            )

    def request_record(self, status='pending_review', compliance='yes'):
        checklist = get_accreditation_checklist()
        answers = {item['id']: {'compliance': compliance} for section in checklist['sections'] for item in section['items']}
        return AccreditationRequest.objects.create(cdc=self.cdc, requested_by=self.users['cdw'],
            status=status, checklist_snapshot=checklist, checklist_answers=answers)

    def test_new_accreditation_requires_preparation_without_creating_partial_request(self):
        self.login('cdw')
        self.assertEqual(self.client.post('/api/accreditation-requests/', {'cdc': 'invalid'}).status_code, 400)
        self.assertEqual(self.client.post('/api/accreditation-requests/', {'cdc': self.cdc.pk}).status_code, 400)
        self.assertFalse(AccreditationRequest.objects.exists())
        self.prepare()
        response = self.client.post('/api/accreditation-requests/', {'cdc': self.cdc.pk})
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(self.client.post('/api/accreditation-requests/', {'cdc': self.cdc.pk}).status_code, 400)

    def test_admin_cannot_skip_staff_stage_or_approve_failing_evaluation(self):
        item = self.request_record()
        self.login('admin')
        url = f'/api/accreditation-requests/{item.pk}/admin-decision/'
        self.assertEqual(self.client.post(url, {'decision': 'approved'}).status_code, 400)
        item.status = 'forwarded_to_admin'
        item.checklist_answers = {key: {'compliance': 'no'} for key in item.checklist_answers}
        item.percentage = 100  # Forged cached score must not be trusted.
        item.save()
        self.assertEqual(self.client.post(url, {'decision': 'approved'}).status_code, 400)
        self.cdc.refresh_from_db()
        self.assertFalse(self.cdc.is_accredited)
        self.assertFalse(PermitRecord.objects.exists())

    def test_staff_cannot_forge_final_status_or_change_finalized_request(self):
        item = self.request_record('under_evaluation')
        self.login('staff')
        url = f'/api/accreditation-requests/{item.pk}/save-checklist/'
        self.assertEqual(self.client.post(url, {'status': 'approved'}, format='json').status_code, 400)
        self.assertEqual(self.client.post(url, {'checklist_answers': {'unknown': {'compliance': 'yes'}}}, format='json').status_code, 400)
        item.status = 'approved'; item.save()
        for action in ['start-evaluation', 'forward-to-admin', 'save-checklist']:
            self.assertEqual(self.client.post(f'/api/accreditation-requests/{item.pk}/{action}/', {}, format='json').status_code, 400)

    def test_approval_is_idempotent_and_conflicting_final_decision_is_blocked(self):
        item = self.request_record('forwarded_to_admin')
        self.login('admin')
        url = f'/api/accreditation-requests/{item.pk}/admin-decision/'
        first = self.client.post(url, {'decision': 'approved'})
        self.assertEqual(first.status_code, 200, first.data)
        self.assertTrue(first.data['certificate_number'])
        self.assertEqual(first.data['percentage'], 100)
        self.assertEqual(self.client.post(url, {'decision': 'approved'}).status_code, 200)
        self.assertEqual(PermitRecord.objects.filter(cdc=self.cdc).count(), 1)
        self.assertEqual(AuthorityDocument.objects.filter(cdc=self.cdc).count(), 1)
        self.assertEqual(self.client.post(url, {'decision': 'rejected'}).status_code, 409)
        self.cdc.refresh_from_db()
        self.assertTrue(self.cdc.is_accredited)

    def test_document_generation_failure_rolls_back_grant_records(self):
        item = self.request_record('forwarded_to_admin')
        self.login('admin')
        with patch('core.views.accreditation_request_view.build_grant_to_operate_pdf', side_effect=RuntimeError('test storage failure')):
            with self.assertRaises(RuntimeError):
                self.client.post(f'/api/accreditation-requests/{item.pk}/admin-decision/', {'decision': 'approved'})
        self.cdc.refresh_from_db(); item.refresh_from_db()
        self.assertFalse(self.cdc.is_accredited)
        self.assertEqual(item.status, 'forwarded_to_admin')
        self.assertFalse(PermitRecord.objects.exists())
        self.assertFalse(AuthorityDocument.objects.exists())

    def test_generic_cdc_edit_and_legacy_action_cannot_issue_grant(self):
        self.login('staff')
        response = self.client.patch(f'/api/cdcs/{self.cdc.pk}/', {
            'is_accredited': True, 'accreditation_status': 'accredited',
            'license_number': 'FORGED', 'license_expiry_date': '2099-01-01'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.cdc.refresh_from_db()
        self.assertFalse(self.cdc.is_accredited)
        self.login('admin')
        self.assertEqual(self.client.post(f'/api/cdcs/{self.cdc.pk}/accredit/', {'status': 'accredited'}).status_code, 405)

    def test_operating_writes_require_grant_but_reading_history_is_preserved(self):
        self.login('cdw')
        response = self.client.post('/api/safety-incidents/', {'cdc': self.cdc.pk, 'description': 'Test'}, format='json')
        self.assertEqual(response.status_code, 403, response.data)
        self.assertFalse(SafetyIncident.objects.exists())
        self.grant()
        response = self.client.post('/api/safety-incidents/', {'cdc': self.cdc.pk, 'description': 'Test'}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.cdc.is_accredited = False; self.cdc.save()
        self.assertEqual(self.client.get(f'/api/safety-incidents/{response.data["id"]}/').status_code, 200)

    def test_office_monitoring_roles_do_not_get_report_workspaces(self):
        for role in ['cho', 'planning']:
            self.login(role)
            for endpoint in ['reports', 'report-drafts', 'special-needs-assessments']:
                self.assertEqual(self.client.get(f'/api/{endpoint}/').status_code, 403)
            self.assertEqual(self.client.get('/api/cdcs/').status_code, 200)

    def test_server_derives_assessment_result_and_rejects_invalid_score(self):
        self.grant()
        child = Child.objects.create(cdc=self.cdc, barangay=self.barangay, academic_year=self.year, name='Sample child', age=3)
        self.login('cdw')
        payload = {'cdc': self.cdc.pk, 'child': child.pk, 'checklist': full_checklist(),
                   'domain_scores': {'standard_score': '85', 'gross_motor': {'raw_score': 999}},
                   'result': 'for_referral', 'status': 'draft'}
        response = self.client.post('/api/special-needs-assessments/', payload, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['result'], 'no_concern')
        self.assertNotEqual(response.data['domain_scores']['gross_motor']['raw_score'], 999)
        payload['domain_scores']['standard_score'] = 'NaN'
        self.assertEqual(self.client.post('/api/special-needs-assessments/', payload, format='json').status_code, 400)

    def test_unknown_or_duplicate_assessment_items_cannot_inflate_score(self):
        checklist = full_checklist()
        domain = DOMAINS[0]['key']
        checklist[domain].append(checklist[domain][0])
        from rest_framework.exceptions import ValidationError
        with self.assertRaises(ValidationError):
            score_assessment(checklist, {})

    def test_upload_checks_every_row_including_csv_fallback(self):
        content = ('name,date_of_birth,sex,barangay,guardian_name\n'
                   'Ana,2023-01-01,Female,Barangay 1,Maria\n'
                   'Ana,2023-01-01,Female,Barangay 1,Maria\n'
                   'Ben,not-a-date,Male,Unknown,\n').encode()
        for pandas in [True, False]:
            with patch('core.services.population_analytics_service.PANDAS_AVAILABLE', pandas):
                preview = PopulationAnalyticsService.preview_upload_file(SimpleUploadedFile('data.csv', content))
            self.assertFalse(preview['valid'], preview)
            self.assertEqual(preview['invalid_row_count'], 2)
            self.assertEqual([row['row'] for row in preview['row_errors']], [3, 4])
        self.assertFalse(PopulationDataSubmission.objects.exists())

    def test_clean_upload_and_future_dob(self):
        good = b'name,date_of_birth,sex,barangay,guardian_name\nAna,2023-01-01,Female,Barangay 1,Maria\n'
        self.assertTrue(PopulationAnalyticsService.preview_upload_file(SimpleUploadedFile('data.csv', good))['valid'])
        bad = good.replace(b'2023-01-01', b'2999-01-01')
        self.assertFalse(PopulationAnalyticsService.preview_upload_file(SimpleUploadedFile('data.csv', bad))['valid'])

    def test_report_submission_cannot_claim_approval_or_timeliness(self):
        self.grant(); self.login('cdw')
        response = self.client.post('/api/reports/', {'cdc': self.cdc.pk, 'report_type': 'form6',
            'quarter': 1, 'year': 2001, 'is_complete': True, 'is_on_time': True}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertFalse(response.data['is_on_time'])
        self.assertFalse(response.data['is_complete'])
        self.assertEqual(response.data['deadline_date'], '2001-04-15')

    def test_deadlines_cover_monthly_quarterly_annual_and_manila_boundary(self):
        self.assertEqual(report_deadline(2026, 'monthly', month=12), date(2027, 1, 15))
        self.assertEqual(report_deadline(2026, quarter=2), date(2026, 7, 15))
        self.assertEqual(report_deadline(2026, 'annual'), date(2027, 1, 15))
        self.assertEqual(submission_date(datetime(2026, 7, 15, 17, tzinfo=dt_timezone.utc)), date(2026, 7, 16))

    def test_legacy_invalid_period_remains_readable(self):
        from core.serializers.report_serializer import ReportSerializer
        record = Report.objects.create(cdc=self.cdc, submitted_by=self.users['cdw'],
            year=2026, quarter=0, period_type='monthly', month=0)
        data = ReportSerializer(record).data
        self.assertIsNone(data['deadline_date'])
        self.assertIsNone(data['days_until_deadline'])

    def test_scheduled_processing_can_run_without_opening_the_website(self):
        from django.core.management import call_command
        from io import StringIO
        with patch('core.management.commands.process_population_requests.process_schedules', return_value=1) as schedules, \
             patch('core.management.commands.process_population_requests.process_reminders') as reminders:
            call_command('process_population_requests', stdout=StringIO())
        schedules.assert_called_once()
        reminders.assert_called_once()
        # A one-shot command invoked by a transaction must not close its caller's connection.
        self.assertTrue(User.objects.filter(pk=self.users['admin'].pk).exists())

    def test_performance_uses_all_available_sessions(self):
        self.cdc.current_enrollment = 60
        self.cdc.capacity_per_session = 30
        self.cdc.sessions_per_day = 3
        self.cdc.save()
        score = compute_performance_score(self.cdc)
        self.assertAlmostEqual(score.performance_score, 60 / 90 * 100)

    def test_new_annual_and_monthly_readiness_agree_without_rewriting_saved_report(self):
        from core.services.center_summary_service import CenterSummaryService
        original = Report.objects.create(cdc=self.cdc, submitted_by=self.users['cdw'],
            year=2026, quarter=1, payload={'auto_calculated': {'healthScore': 12.5}})
        self.grant()
        monthly = CenterSummaryService.build(self.cdc, 'monthly', 2026, month=1)
        annual = CenterSummaryService.build(self.cdc, 'annual', 2026)
        for key in ['healthScore', 'curriculumScore', 'facilityScore', 'complianceScore', 'staffingScore']:
            self.assertEqual(monthly['auto_calculated'][key], annual['auto_calculated'][key])
        original.refresh_from_db()
        self.assertEqual(original.payload['auto_calculated']['healthScore'], 12.5)


@skipUnless(connection.vendor == 'postgresql', 'Requires disposable PostgreSQL row locking.')
class ConcurrentApprovalTests(TransactionTestCase):
    def setUp(self):
        HardeningTests.setUp(self)

    def concurrent_post(self, url, payload, role):
        barrier = Barrier(2)
        user_id = self.users[role].pk

        def submit():
            close_old_connections()
            try:
                client = APIClient()
                client.force_authenticate(User.objects.get(pk=user_id))
                barrier.wait(timeout=15)
                return client.post(url, payload, format='json').status_code
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as workers:
            futures = [workers.submit(submit) for _ in range(2)]
            return sorted(future.result(timeout=30) for future in futures)

    def test_simultaneous_approval_issues_one_grant(self):
        item = HardeningTests.request_record(self, 'forwarded_to_admin')
        statuses = self.concurrent_post(f'/api/accreditation-requests/{item.pk}/admin-decision/',
                                        {'decision': 'approved'}, 'admin')
        self.assertEqual(statuses, [200, 200])
        self.assertEqual(PermitRecord.objects.filter(cdc=self.cdc).count(), 1)
        self.assertEqual(AuthorityDocument.objects.filter(cdc=self.cdc).count(), 1)

    def test_simultaneous_new_requests_do_not_duplicate_workflow(self):
        HardeningTests.prepare(self)
        statuses = self.concurrent_post('/api/accreditation-requests/', {'cdc': self.cdc.pk}, 'cdw')
        self.assertEqual(statuses, [201, 400])
        self.assertEqual(AccreditationRequest.objects.filter(cdc=self.cdc).count(), 1)
