from datetime import date
from django.test import TestCase
from rest_framework.test import APIClient
from core.models import Barangay, CDC, Child, ChildAttendance, User


class DailyAttendanceTests(TestCase):
    def setUp(self):
        self.barangay = Barangay.objects.create(name='Cotta', population_children_3_4=100)
        self.cdw = User.objects.create_user(username='cdw_att', password='Password!123', role='cdw')
        self.admin = User.objects.create_user(username='admin_att', password='Password!123', role='admin')
        self.cdc = CDC.objects.create(
            name='Cotta CDC', barangay=self.barangay, assigned_cdw=self.cdw,
            latitude=13.9372, longitude=121.6172, max_capacity=30,
        )
        self.child1 = Child.objects.create(
            cdc=self.cdc, barangay=self.barangay, first_name='Ana', last_name='Cruz',
            age=4, current_status='enrolled',
        )
        self.child2 = Child.objects.create(
            cdc=self.cdc, barangay=self.barangay, first_name='Ben', last_name='Reyes',
            age=3, current_status='enrolled',
        )

    def test_cdw_can_record_and_read_daily_attendance(self):
        client = APIClient()
        client.force_authenticate(user=self.cdw)
        res = client.post('/api/attendance/bulk-save/', {
            'date': '2026-12-14',
            'entries': [
                {'child_id': self.child1.id, 'status': 'present', 'remarks': ''},
                {'child_id': self.child2.id, 'status': 'excused', 'remarks': 'Clinic visit'},
            ],
        }, format='json')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data['summary']['present_count'], 1)
        self.assertEqual(res.data['summary']['excused_count'], 1)
        self.assertEqual(ChildAttendance.objects.filter(cdc=self.cdc, date=date(2026, 12, 14)).count(), 2)

    def test_admin_can_monitor_attendance_read_only(self):
        client = APIClient()
        client.force_authenticate(user=self.admin)
        get_res = client.get('/api/attendance/', {'date': '2026-12-14', 'cdc_id': self.cdc.id})
        self.assertEqual(get_res.status_code, 200)
        self.assertFalse(get_res.data['can_edit'])

        post_res = client.post('/api/attendance/bulk-save/', {
            'date': '2026-12-14',
            'entries': [{'child_id': self.child1.id, 'status': 'present'}],
        }, format='json')
        self.assertEqual(post_res.status_code, 403)
