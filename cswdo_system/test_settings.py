"""Isolated tests: never connects to the configured application database.

Run: python manage.py test --settings=cswdo_system.test_settings
PostgreSQL-only concurrency semantics still require a separate integration run.
"""
import os
import tempfile

# Only affects this explicitly selected test process.
os.environ.setdefault('SECRET_KEY', 'isolated-tests-only-not-for-deployment')
os.environ['DEBUG'] = 'True'

from .settings import *  # noqa: E402,F403

DATABASES = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': ':memory:'}}
PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']
_test_media = tempfile.TemporaryDirectory(prefix='cswdo-test-media-')
MEDIA_ROOT = _test_media.name
PRIVATE_MEDIA_ROOT = _test_media.name
STORAGES = {
    'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
    'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
}
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    'DEFAULT_THROTTLE_CLASSES': (),
}
