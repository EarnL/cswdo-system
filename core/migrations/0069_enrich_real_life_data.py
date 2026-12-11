from django.core.management import call_command
from django.db import migrations


def enrich_existing_database(apps, schema_editor):
    CDC = apps.get_model('core', 'CDC')
    # Only enrich populated production/demo databases; skip empty test databases.
    if CDC.objects.count() >= 5:
        call_command('enrich_complete_real_data')


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0068_eccd_official_result_bands'),
    ]

    operations = [
        migrations.RunPython(enrich_existing_database, migrations.RunPython.noop),
    ]
