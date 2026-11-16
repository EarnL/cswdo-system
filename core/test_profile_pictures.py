from io import BytesIO
from tempfile import TemporaryDirectory
from PIL import Image
from django.test import TestCase, override_settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.files.base import ContentFile
from rest_framework.test import APIClient
from core.models import User, ProfilePicture
from django.apps import apps
from django.db import connection
from importlib import import_module
from types import SimpleNamespace
from rest_framework_simplejwt.tokens import RefreshToken


def photo():
    content = BytesIO()
    Image.new('RGB', (8, 8), 'blue').save(content, format='PNG')
    return SimpleUploadedFile('avatar.png', content.getvalue(), content_type='image/png')


class ProfilePictureTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='profile-test', role='staff',
            phone_number='09171234567', employee_id='EMP-001')
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_photo_survives_missing_filesystem_and_remains_private(self):
        response = self.client.patch('/api/profile/', {'profile_picture': photo()}, format='multipart')
        self.assertEqual(response.status_code, 200, response.data)
        self.user.refresh_from_db()
        url = '/media/' + self.user.profile_picture.name
        with TemporaryDirectory() as empty, override_settings(MEDIA_ROOT=empty):
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response['Content-Type'], 'image/png')
            self.assertEqual(response.content, bytes(ProfilePicture.objects.get(user=self.user).content))
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_legacy_disk_photo_still_displays(self):
        with TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            self.user.profile_picture.save('legacy.png', ContentFile(photo().read()))
            response = self.client.get('/media/' + self.user.profile_picture.name)
            self.assertEqual(response.status_code, 200)
            response.close()

    def test_migration_preserves_readable_legacy_photos_and_skips_missing_files(self):
        with TemporaryDirectory() as root, override_settings(MEDIA_ROOT=root):
            self.user.profile_picture.save('preserve.png', ContentFile(photo().read()))
            User.objects.create_user(username='missing-photo', profile_picture='profile_pictures/missing.png')
            migration = import_module('core.migrations.0065_durable_profile_pictures')
            migration.preserve_existing_pictures(apps, SimpleNamespace(connection=connection))
            migration.preserve_existing_pictures(apps, SimpleNamespace(connection=connection))
            self.assertEqual(ProfilePicture.objects.count(), 1)
        response = self.client.get('/media/' + self.user.profile_picture.name)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, bytes(ProfilePicture.objects.get(user=self.user).content))

    def test_image_load_accepts_jwt_without_requiring_media_cookie(self):
        self.client.patch('/api/profile/', {'profile_picture': photo()}, format='multipart')
        self.user.refresh_from_db()
        self.client.force_authenticate(None)
        self.client.cookies.clear()
        token = str(RefreshToken.for_user(self.user).access_token)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        response = self.client.get('/media/' + self.user.profile_picture.name)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'image/png')

    def test_replacing_photo_invalidates_old_url_and_does_not_accumulate_rows(self):
        first = self.client.patch('/api/profile/', {'profile_picture': photo()}, format='multipart')
        old_url = first.data['profile_picture_url']
        second = self.client.patch('/api/profile/', {'profile_picture': photo()}, format='multipart')
        self.assertNotEqual(old_url, second.data['profile_picture_url'])
        self.assertEqual(ProfilePicture.objects.filter(user=self.user).count(), 1)
        self.assertEqual(self.client.get(old_url).status_code, 404)

    def test_invalid_or_missing_required_fields_block_save(self):
        for field, values in {'phone_number': ['', ' ', None, 'abc', '123'],
                              'employee_id': ['', ' ', None, '---', 'x' * 21]}.items():
            for value in values:
                with self.subTest(field=field, value=value):
                    response = self.client.patch('/api/profile/', {field: value}, format='json')
                    self.assertEqual(response.status_code, 400)
                    self.assertIn(field, response.data)
        self.user.phone_number = None
        self.user.employee_id = None
        self.user.save()
        response = self.client.patch('/api/profile/', {'bio': 'Must not save'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('phone_number', response.data)
        self.assertIn('employee_id', response.data)
        self.user.refresh_from_db()
        self.assertNotEqual(self.user.bio, 'Must not save')
        response = self.client.patch('/api/profile/', {'phone_number': '09171234567', 'employee_id': 'EMP-002'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)

    def test_invalid_image_does_not_replace_saved_photo(self):
        self.client.patch('/api/profile/', {'profile_picture': photo()}, format='multipart')
        original = ProfilePicture.objects.get(user=self.user).name
        response = self.client.patch('/api/profile/', {'profile_picture': SimpleUploadedFile('bad.png', b'not an image')}, format='multipart')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(ProfilePicture.objects.get(user=self.user).name, original)
