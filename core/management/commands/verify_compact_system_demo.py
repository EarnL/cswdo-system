"""Verify the compact demo's map coverage, preserved history and role APIs."""
import json
from pathlib import Path
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Count
from django.test import override_settings
from rest_framework.test import APIClient
from core import models as m
from core.management.commands.verify_demo_data import preserve_transaction_connection
from core.services.map_basis_service import shared_map_rows


class Command(BaseCommand):
    help = 'Check compact demo integrity and exercise API reads with changes rolled back.'

    def handle(self, *args, **options):
        manifest = json.loads((settings.BASE_DIR / 'output/compact-demo-manifest.json').read_text())
        checks = []
        def check(label, passed):
            checks.append({'check': label, 'passed': bool(passed)})
        source = m.PopulationDataSubmission.objects.get(pk=manifest['source_id'])
        rows = shared_map_rows(source.academic_year)
        check('All 33 barangays have centers and a current basis', len(rows) == 33 and all(
            r['public_cdc']['centers'] and r['population']['has_current_basis'] for r in rows))
        check('Small population matches map total', sum(r['population']['children_3_4'] for r in rows) == manifest['population'] < 1500)
        check('All three heatmap coverage scenarios', set(r['service_signal']['need_level'] for r in rows) == {'watch', 'elevated', 'critical'})
        check('One current population basis', list(m.PopulationDataSubmission.objects.filter(
            academic_year=source.academic_year, status='current_basis').values_list('pk', flat=True)) == [source.pk])
        check('Population membership matches basis', source.memberships.count() == manifest['population'])
        check('Previous current bases archived with snapshots', all(
            m.PopulationDataSubmission.objects.filter(pk=pk, status='archived').exists() and
            m.PopulationBasisSnapshot.objects.filter(submission_id=pk).exists() for pk in manifest['archived_source_ids']))
        backup = json.loads((Path(manifest['backup']) / 'manifest.json').read_text())
        check('Existing people retained', m.Child.objects.count() >= backup['counts_before']['Child'])
        check('Existing reports retained', m.Report.objects.count() >= backup['counts_before']['Report'])
        check('One center per worker', not m.CDC.objects.exclude(assigned_cdw=None).values('assigned_cdw').annotate(n=Count('pk')).filter(n__gt=1).exists())
        client = APIClient()
        with override_settings(ALLOWED_HOSTS=['testserver', 'localhost', '127.0.0.1']), preserve_transaction_connection(), transaction.atomic():
            public = client.get('/api/public-map/')
            check('Anonymous public map returns all barangays', public.status_code == 200 and len(public.data) == 33)
            check('Public map contains no child identities', public.status_code == 200 and all(
                'children' not in r and 'memberships' not in r for r in public.data))
            for role in ('admin', 'staff', 'cho', 'planning'):
                client.force_authenticate(m.User.objects.get(username='sample_' + role))
                for endpoint in ('dashboard', 'notifications', 'population-data'):
                    check(f'{role}: {endpoint}', client.get(f'/api/{endpoint}/').status_code == 200)
            client.force_authenticate(m.User.objects.get(username='sample_admin'))
            check('Private map loads', client.get('/api/heatmap/').status_code == 200)
            for account in manifest['accounts']:
                center = m.CDC.objects.get(pk=account['cdc_id'])
                check(f'{center.name}: valid coordinates', 13 < center.latitude < 15 and 121 < center.longitude < 122)
                check(f'{center.name}: demo basis applied', m.CDCPopulationBasis.objects.filter(cdc=center, submission=source).exists())
                check(f'{center.name}: linked care and program records', all(model.objects.filter(cdc=center).exists()
                    for model in (m.ChildHealthRecord, m.SpecialNeedsAssessment, m.FeedingProgram, m.ParentSeminar,
                                  m.StaffProfile, m.CurriculumPlan, m.Report, m.AuthorityDocument)))
            account = manifest['accounts'][0]
            worker = m.User.objects.get(username=account['username'])
            check('New demo worker password works', worker.check_password('SampleDemo!2026'))
            client.force_authenticate(worker)
            for endpoint in ('dashboard', 'cdcs', 'children/record-context', 'children/enrollment-options',
                'reports', 'child-health-records', 'special-needs-assessments', 'staff-profiles',
                'feeding-programs', 'parent-seminars', 'curriculum-plans', 'authority-documents',
                f'cdcs/{account["cdc_id"]}/population-basis'):
                check(f'New CDW: {endpoint}', client.get(f'/api/{endpoint}/').status_code == 200)
            center = m.CDC.objects.get(pk=account['cdc_id'])
            candidate = m.Child.objects.filter(population_memberships__submission=source,
                barangay=center.barangay, current_status='not_enrolled', cdc__isnull=True).first()
            response = client.post('/api/children/enroll/', {
                'child_id': candidate.pk, 'cdc': center.pk, 'academic_year': source.academic_year_id,
                'enrollment_date': str(source.academic_year.start_date),
                'guardian_name': 'Demo Guardian', 'contact_number': '00000000000'}, format='json')
            check('New CDW can enroll a current-basis child (rolled back)', response.status_code == 200)
            other = m.CDC.objects.exclude(pk=account['cdc_id']).first()
            check('New CDW cannot read another center', client.get(f'/api/cdcs/{other.pk}/').status_code == 404)
            transaction.set_rollback(True)
        output = {'passed': sum(c['passed'] for c in checks), 'total': len(checks),
                  'failed': [c for c in checks if not c['passed']], 'checks': checks}
        path = settings.BASE_DIR / 'output/compact-demo-verification.json'
        path.write_text(json.dumps(output, indent=2), encoding='utf-8')
        self.stdout.write(f'{output["passed"]}/{len(checks)} checks passed; {path}')
        if output['failed']:
            raise CommandError(str(output['failed']))
