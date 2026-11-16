"""Only for the disposable local PostgreSQL cluster used by hardening tests.

Never uses POSTGRES_* or DATABASE_URL as its test connection settings.
"""
from .test_settings import *  # noqa: F403

DATABASES = {'default': {
    'ENGINE': 'django.db.backends.postgresql',
    'NAME': 'postgres',
    'USER': 'cswdo_isolated_test',
    'PASSWORD': '',
    'HOST': '127.0.0.1',
    'PORT': '55479',
    'TEST': {'NAME': 'test_cswdo_hardening'},
}}
