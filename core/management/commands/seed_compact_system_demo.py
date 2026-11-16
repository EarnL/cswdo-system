"""Local, additive citywide demo; publish a small basis without deleting people."""
from collections import Counter
from datetime import date, timedelta
import hashlib
import json
from pathlib import Path

from django.conf import settings
from django.core.management.base import CommandError
from django.db import connection, transaction
from django.utils import timezone

from core import models as m
from core.management.commands.seed_sample_data import Command as Base
from core.management.commands.seed_feature_samples import Command as Accounts
from core.management.commands.seed_large_barangay_samples import Command as Geography
from core.services.data_integration_service import DataIntegrationService as Integration
from core.services.map_basis_service import shared_map_rows
from core.services.population_basis_service import apply_basis


TITLE = '[COMPACT DEMO] Lucena citywide population'


class Command(Base):
    help = 'Add missing barangay centers and publish a small fictional LOCAL population basis.'

    def add_arguments(self, parser):
        parser.add_argument('--execute', action='store_true')
        parser.add_argument('--backup', help='Verified backup directory containing database.dump and manifest.json.')

    def put(self, model, lookup, **values):
        lookup = dict(lookup)
        if model == m.Child:
            lookup['student_id'] = f'COMPACT-{self.current_center.pk}-{lookup["student_id"].split("-")[-1]}'
        if model == m.AuthorityDocument:
            lookup['document_number'] = f'COMPACT-GTO-{self.current_center.pk}'
        return super().put(model, lookup, **values)

    def handle(self, *args, **options):
        cfg = connection.settings_dict
        if cfg.get('HOST') not in ('localhost', '127.0.0.1', '::1') or not settings.DEBUG:
            raise CommandError('This demo command requires DEBUG=True and an explicit loopback database host.')
        self.year = m.AcademicYear.get_current()
        if m.PopulationDataSubmission.objects.filter(title=TITLE, academic_year=self.year).exists():
            self.stdout.write('Compact demo already exists; no records changed. See output/compact-demo-manifest.json.')
            return
        missing = list(m.Barangay.objects.exclude(id__in=m.CDC.objects.values('barangay_id')).order_by('name'))
        if not options['execute']:
            self.stdout.write(f'Plan: add {len(missing)} missing barangay centers; preserve all existing people and centers; archive previous current bases. Use --execute --backup DIRECTORY.')
            return
        if not options['backup']:
            raise CommandError('A verified pre-change backup is required.')
        backup = Path(options['backup']).resolve()
        manifest = json.loads((backup / 'manifest.json').read_text(encoding='utf-8'))
        if manifest['database'] != cfg['NAME'] or manifest['host'] != cfg['HOST']:
            raise CommandError('Backup belongs to a different database.')
        dump = backup / 'database.dump'
        if manifest['dump_sha256'] != hashlib.sha256(dump.read_bytes()).hexdigest():
            raise CommandError('Backup checksum does not match.')
        self.today, self.now = timezone.localdate(), timezone.now()
        self.created, self.records, self.centers = Counter(), [], []
        before_people = set(m.Child.objects.values_list('pk', flat=True))
        before_sources = list(m.PopulationDataSubmission.objects.filter(academic_year=self.year, status='current_basis').values_list('pk', flat=True))
        geo = json.loads((settings.BASE_DIR / 'frontend/src/data/lucenaBarangays.json').read_text(encoding='utf-8'))
        features = {f['properties']['brgy_name']: f for f in geo['features']}
        accounts = []
        with transaction.atomic():
            m.AcademicYear.objects.select_for_update().get(pk=self.year.pk)
            self.users = {role: Accounts.account(self, 'sample_' + role, role) for role in ('admin', 'staff', 'cho', 'planning')}
            self.admin, self.staff = self.users['admin'], self.users['staff']
            self.guide = self.put(m.CurriculumGuide, {'title': '[COMPACT DEMO] Community learning'},
                school_year=self.year.name, created_by=self.staff, description='Fictional local demonstration curriculum.',
                learning_domains=['physical', 'cognitive', 'language', 'socio_emotional'])
            self.pdf(self.guide, 'attachment', self.guide.title)
            for number, barangay in enumerate(missing):
                scenario = number % 3
                self.cdw = Accounts.account(self, f'demo_barangay_{barangay.pk}_cdw', 'cdw')
                latitude, longitude = Geography.marker(features[barangay.name])
                center = self.put(m.CDC, {'name': f'[DEMO] {barangay.name} Child Development Center'},
                    barangay=barangay, assigned_cdw=self.cdw, latitude=latitude, longitude=longitude,
                    max_capacity=12, capacity_per_session=12, sessions_per_day=1,
                    address=f'Fictional demonstration site, {barangay.name}, Lucena City',
                    contact_person=self.cdw.get_full_name(), contact_number='00000000000',
                    email=f'demo.barangay{barangay.pk}@example.test', operating_days='Monday to Friday',
                    operating_hours='08:00 AM - 11:00 AM', building_type='barangay', total_area=65,
                    has_water_supply=True, has_sanitation=True, has_electricity=True, offers_preschool=True,
                    has_feeding_program=True, has_health_services=True, total_staff=2, qualified_caregivers=1, volunteers=1,
                    establishment_date=date(2023, 6, 1), is_accredited=True, accreditation_status='accredited',
                    license_number=f'COMPACT-{barangay.pk}', accreditation_date=self.today-timedelta(days=60),
                    license_expiry_date=self.today+timedelta(days=365), accredited_by=self.admin,
                    special_notes='FICTIONAL LOCAL DEMO. Polygon-interior marker is not a real facility address.')
                self.current_center = center
                self.seed_center(center, scenario, [8, 6, 4][scenario])
                self.centers.append(center)
                accounts.append({'username': self.cdw.username, 'cdc_id': center.pk, 'barangay': barangay.name})
                self.stdout.write(f'Prepared {barangay.name}')

            # Include existing enrolled identities so the smaller denominator stays truthful.
            # Old population-only identities and care histories remain untouched.
            rows = []
            for index, barangay in enumerate(m.Barangay.objects.order_by('name')):
                children = [c for c in m.Child.objects.filter(academic_year=self.year, barangay=barangay,
                    current_status='enrolled', cdc__isnull=False) if c.is_daycare_eligible(self.year)]
                for child in children:
                    rows.append({'name': child.name, 'date_of_birth': str(child.date_of_birth) if child.date_of_birth else '',
                        'age': child.age_for_academic_year(self.year), 'gender': child.sex,
                        'barangay': barangay.name, 'enrolled': True})
                # Three coverage scenarios using actual enrollment, never overriding calculations.
                target = max(10, round(len(children) / [0.8, 0.5, 0.2][index % 3]))
                for n in range(target-len(children)):
                    rows.append({'name': f'Demo Population {barangay.pk} Child {n+1:02}',
                        'date_of_birth': str(date(self.year.start_year-3-n%2, 1, 15)),
                        'age': 3+n%2, 'gender': 'female' if n%2 else 'male',
                        'barangay': barangay.name, 'enrolled': False,
                        'guardian_name': f'Demo Guardian {barangay.pk}-{n+1}', 'contact_number': '00000000000'})
            source = self.put(m.PopulationDataSubmission, {'title': TITLE, 'academic_year': self.year},
                submitted_by=self.users['cho'], status='received_by_cswdo', total_population=len(rows),
                total_records=len(rows), data_payload={'rows': rows}, received_by_cswdo_on=self.now,
                description='Fictional small local citywide basis. Previous children, submissions and care histories retained.',
                barangay_breakdown=dict(Counter(r['barangay'] for r in rows)),
                gender_distribution=dict(Counter(r['gender'] for r in rows)),
                age_distribution=dict(Counter(str(r['age']) for r in rows)))
            for action, status, actor in [('submitted', 'submitted', self.users['cho']),
                    ('validated_by_planning', 'sent_to_cswdo', self.users['planning']),
                    ('accepted_by_cswdo', 'received_by_cswdo', self.admin)]:
                self.put(m.PopulationDataHistory, {'submission': source, 'action': action}, status=status,
                    acted_by=actor, message='Fictional local demo workflow; not an official submission.', current_location='CSWDO')
            result = Integration.process_population_submission(source.pk)
            if not result['success']:
                raise CommandError(str(result))
            for center in self.centers:
                apply_basis(center.pk, source.pk, center.assigned_cdw)
            if not before_people.issubset(set(m.Child.objects.values_list('pk', flat=True))):
                raise CommandError('Existing child preservation check failed.')
            if m.PopulationDataSubmission.objects.filter(pk__in=before_sources).exclude(status='archived').exists():
                raise CommandError('Previous basis was not archived.')
            map_rows = shared_map_rows(self.year)
            if len(map_rows) != 33 or any(not r['population']['has_current_basis'] or not r['public_cdc']['centers'] for r in map_rows):
                raise CommandError('Citywide map coverage check failed.')
        output = {'academic_year': self.year.name, 'source_id': source.pk, 'population': len(rows),
            'new_centers': len(self.centers), 'total_centers': m.CDC.objects.count(),
            'old_children_preserved': len(before_people), 'archived_source_ids': before_sources,
            'backup': str(backup), 'created_this_run': dict(self.created), 'accounts': accounts,
            'map_signals': dict(Counter(r['service_signal']['need_level'] for r in map_rows))}
        path = settings.BASE_DIR / 'output/compact-demo-manifest.json'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(output, indent=2), encoding='utf-8')
        self.stdout.write(self.style.SUCCESS(json.dumps({k: v for k, v in output.items() if k != 'accounts'}, indent=2)))
