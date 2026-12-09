import json
import tempfile
from unittest.mock import patch

from django.core.files.storage import FileSystemStorage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from core.models import Barangay, CDC, Child, PreOpeningRequirement, User
from core.services.grant_to_operate_service import GrantToOperateService
from core.services.preopening_service import SECTIONS


def build_valid_section_payload(section):
    payload = {}
    for field in section['fields']:
        if field['kind'] == 'checkbox_group':
            payload[field['key']] = [field['options'][0]]
        elif field['kind'] == 'number':
            payload[field['key']] = '30'
        elif field['kind'] == 'date':
            payload[field['key']] = '2026-01-15'
        elif field['kind'] == 'select':
            payload[field['key']] = field['options'][0]
        else:
            payload[field['key']] = 'Verified entry'
    return payload


class PreOpeningTests(TestCase):
    def setUp(self):
        self.worker = User.objects.create(username='preparing', role='cdw')
        self.other = User.objects.create(username='other', role='cdw')
        self.staff = User.objects.create(username='reviewer', role='staff')
        self.barangay = Barangay.objects.create(name='Test barangay', population_children_3_4=0)
        self.brgy_official = User.objects.create(username='brgy_test', role='barangay', barangay=self.barangay)
        self.center = CDC.objects.create(
            name='Unopened center',
            barangay=self.barangay,
            assigned_cdw=self.worker,
            latitude=0,
            longitude=0,
            max_capacity=30,
            current_enrollment=0,
        )
        self.url = f'/api/cdcs/{self.center.pk}/pre-opening/'
        self.client = APIClient()
        self.client.force_authenticate(self.worker)
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        storage = patch.object(
            PreOpeningRequirement._meta.get_field('evidence'),
            'storage',
            FileSystemStorage(location=self.temp.name),
        )
        storage.start()
        self.addCleanup(storage.stop)

    def test_unaccredited_worker_can_prepare_all_sections_with_structured_mov_uploads(self):
        for section in SECTIONS:
            data = build_valid_section_payload(section)
            response = self.client.put(
                self.url + section['key'] + '/',
                {
                    'data': json.dumps(data),
                    'evidence': SimpleUploadedFile(f"{section['key']}.pdf", b'%PDF-1.4 test', content_type='application/pdf'),
                },
                format='multipart',
            )
            self.assertEqual(response.status_code, 200, response.data)

        self.assertTrue(response.data['complete'])
        self.assertFalse(Child.objects.exists())
        self.assertFalse(GrantToOperateService.has_valid_grant(self.center))
        self.assertTrue(GrantToOperateService.get_status(self.center)['requirements_complete'])

        # Inline preview + attachment download both work cleanly
        preview = self.client.get(self.url + 'documents/?inline=1')
        self.assertEqual(preview.status_code, 200)
        self.assertIn('inline', preview['Content-Disposition'])
        preview.close()

        download = self.client.get(self.url + 'documents/')
        self.assertEqual(download.status_code, 200)
        download.close()

    def test_drafts_and_replacements_do_not_duplicate_sections(self):
        self.assertEqual(
            self.client.put(self.url + 'staff/', {'data': {'eccd_training_hours': '40'}}, format='json').status_code,
            200,
        )
        self.client.put(self.url + 'staff/', {'data': {'eccd_training_hours': '80'}}, format='json')
        self.assertEqual(PreOpeningRequirement.objects.count(), 1)
        response = self.client.get(self.url)
        self.assertEqual(response.data['completedCount'], 0)
        self.assertEqual(response.data['sections'][1]['data']['eccd_training_hours'], '80')
        self.assertIn('live_evidence', response.data)

    def test_scope_and_read_only_review_including_barangay_role(self):
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.client.put(self.url + 'basic/', {'data': {}}, format='json').status_code, 404)
        self.assertEqual(self.client.get(self.url + 'documents/').status_code, 404)

        self.client.force_authenticate(self.staff)
        self.assertEqual(self.client.get(self.url).status_code, 200)
        self.assertEqual(self.client.put(self.url + 'basic/', {'data': {}}, format='json').status_code, 403)

        self.client.force_authenticate(self.brgy_official)
        self.assertEqual(self.client.get(self.url).status_code, 200)
        self.assertEqual(self.client.put(self.url + 'basic/', {'data': {}}, format='json').status_code, 403)

        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_rejects_workflow_fields_and_invalid_uploads(self):
        for data in [{'is_accredited': True}, [], {'capacity': '-1'}, {'programs_offered': 'not-a-list'}]:
            self.assertEqual(self.client.put(self.url + 'basic/', {'data': data}, format='json').status_code, 400)
        self.assertEqual(
            self.client.put(
                self.url + 'documents/',
                {'data': '{}', 'evidence': SimpleUploadedFile('unsafe.html', b'<script></script>')},
                format='multipart',
            ).status_code,
            400,
        )
        self.center.refresh_from_db()
        self.assertFalse(self.center.is_accredited)
