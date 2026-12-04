"""Backup-first city-wide Lucena CSWDO database reset and realistic seeding."""
from collections import Counter
from datetime import date, datetime, time, timedelta
import csv
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import zipfile
from zoneinfo import ZoneInfo

from django.apps import apps
from django.conf import settings
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, models as django_models, transaction
from django.utils import timezone
from PIL import Image, ImageDraw

from core import models as m
from core.accreditation_checklist import ACCREDITATION_CHECKLIST
from core.report_definitions import QUARTERLY_REPORT_DEFINITIONS, REPORT_TYPE_CHOICES
from core.serializers.accreditation_serializer import compute_checklist_scores
from core.services.analytics_service import compute_performance_score
from core.services.data_integration_service import DataIntegrationService as Integration
from core.services.feeding_program_service import FeedingProgramService
from core.services.map_basis_service import shared_map_rows
from core.services.population_basis_service import apply_basis
from core.services.preopening_service import SECTIONS
from core.services.report_file_service import ReportFileService


FEMALE_NAMES = [
    'Althea', 'Bianca', 'Camille', 'Danica', 'Elaine', 'Faye', 'Giselle', 'Hannah',
    'Isabel', 'Jasmine', 'Katrina', 'Lianne', 'Mikaela', 'Nadine', 'Olivia', 'Patricia',
    'Queenie', 'Rhea', 'Sofia', 'Tricia', 'Valerie', 'Yna', 'Zoe', 'Clarisse',
    'Angelica', 'Beatriz', 'Chloe', 'Denise', 'Erica', 'Francheska', 'Grace', 'Hazel',
]

MALE_NAMES = [
    'Adrian', 'Bryce', 'Caleb', 'Daniel', 'Elias', 'Francis', 'Gabriel', 'Henrik',
    'Ivan', 'Jacob', 'Kenji', 'Lucas', 'Mateo', 'Nathan', 'Oscar', 'Paolo',
    'Rafael', 'Samuel', 'Tristan', 'Victor', 'Xander', 'Zachary', 'Andrei', 'Carlo',
    'Diego', 'Enzo', 'Gino', 'Ian', 'Jared', 'Liam', 'Marco', 'Noah',
]

MOTHER_NAMES = [
    'Marites', 'Rosario', 'Lorna', 'Evelyn', 'Nelia', 'Teresita', 'Aileen', 'Rowena',
    'Gemma', 'Lilibeth', 'Analyn', 'Cherry', 'Jocelyn', 'Myrna', 'Alma', 'Vilma',
    'Grace', 'Sharon', 'Jennifer', 'Melanie', 'Arlene', 'Cathy', 'Diana', 'Edna',
]

FATHER_NAMES = [
    'Roberto', 'Eduardo', 'Ramon', 'Danilo', 'Ernesto', 'Fernando', 'Rolando', 'Nestor',
    'Arturo', 'Ricardo', 'Joel', 'Rogelio', 'Dennis', 'Reynaldo', 'Noel', 'Edwin',
    'Gilbert', 'Alvin', 'Marvin', 'Victor', 'Renato', 'Jaime', 'Benito', 'Lito',
]

CDW_FIRST_NAMES = [
    'Liza', 'Carla', 'Ramon', 'Nina', 'Grace', 'Marisol', 'Teresita', 'Jocelyn',
    'Arlene', 'Rowena', 'Analyn', 'Clarissa', 'Evelyn', 'Aileen', 'Gemma', 'Melanie',
    'Lilibeth', 'Rosario', 'Jennifer', 'Cherry', 'Mylene', 'Sheila', 'Lorna', 'Nelia',
    'Alma', 'Vilma', 'Irene', 'Cathy', 'Maricel', 'Diana', 'Edna', 'gloria',
    'Teresa', 'Norma', 'Lourdes', 'Perla', 'Fe', 'Lydia', 'Corazon', 'Estela',
]

SURNAMES = [
    'Mendoza', 'Santos', 'Reyes', 'Cruz', 'Ramos', 'Garcia', 'Flores', 'Torres',
    'Aquino', 'Castillo', 'Bautista', 'Navarro', 'Lopez', 'Rivera', 'Dela Pena', 'Valdez',
    'Villanueva', 'Salazar', 'Soriano', 'Panganiban', 'Mercado', 'Aguilar', 'Manalo', 'Ocampo',
    'De Guzman', 'Hernandez', 'Pascual', 'Cabrera', 'Escobar', 'Macaraig', 'Marquez', 'Sarmiento',
    'Vergara', 'Enriquez', 'Alcantara', 'Dizon', 'Evangelista', 'Peralta', 'Rosales', 'Villas',
]

PUROKS = [
    'Purok Maligaya', 'Purok Pag-asa', 'Purok Mabuhay', 'Purok Silangan',
    'Purok Bagong Silang', 'Purok Maginhawa', 'Purok Masagana', 'Purok Matahimik',
]

OCCUPATIONS = [
    'Retail Store Owner', 'Tricycle Driver', 'Public Market Vendor', 'Office Clerk',
    'Factory Worker', 'Seamstress', 'Delivery Rider', 'Barangay Health Volunteer',
    'Carpenter', 'Food Stall Operator', 'Fisherman', 'Agricultural Worker',
]

FORBIDDEN_TERMS = (
    'sample', '[sample]', 'demo', '[demo]', 'fictional', 'placeholder',
    'example.test', '00000000000',
)


def slugify(text):
    slug = re.sub(r'[^a-z0-9]+', '_', text.lower()).strip('_')
    slug = slug.replace('_pob', '').strip('_')
    return slug[:24]


def phone_for(seed_int):
    prefixes = ['0917', '0918', '0927', '0995', '0908', '0919', '0928', '0977']
    prefix = prefixes[seed_int % len(prefixes)]
    tail = 1000000 + ((seed_int * 7919 + 13579) % 8999999)
    return f'{prefix}{tail}'


def avatar_png(initials, color_rgb):
    img = Image.new('RGB', (128, 128), color=color_rgb)
    draw = ImageDraw.Draw(img)
    draw.ellipse((8, 8, 120, 120), outline=(255, 255, 255), width=4)
    draw.text((44, 52), initials[:2].upper(), fill=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return buf.getvalue()


def polygon_interior_point(feature, offset_index=0):
    polygons = feature['geometry']['coordinates']
    if feature['geometry']['type'] == 'Polygon':
        polygons = [polygons]

    def area(ring):
        return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:])))

    polygon = max(polygons, key=lambda item: area(item[0]))
    ring = polygon[0]
    west, east = min(p[0] for p in ring), max(p[0] for p in ring)
    south, north = min(p[1] for p in ring), max(p[1] for p in ring)

    def inside(lng, lat, boundary):
        crossings = False
        for a, b in zip(boundary, boundary[1:]):
            if (a[1] > lat) != (b[1] > lat):
                cross = a[0] + (lat - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
                if lng < cross:
                    crossings = not crossings
        return crossings

    candidates = [
        (west + (east - west) * col / 20, south + (north - south) * row / 20)
        for col in range(1, 20)
        for row in range(1, 20)
    ]
    candidates = [
        pt for pt in candidates
        if inside(*pt, ring) and not any(inside(*pt, hole) for hole in polygon[1:])
    ]
    if not candidates:
        return (south + north) / 2, (west + east) / 2
    cx, cy = (west + east) / 2, (south + north) / 2
    candidates.sort(key=lambda pt: (pt[0] - cx) ** 2 + (pt[1] - cy) ** 2)
    chosen = candidates[min(offset_index * 3, len(candidates) - 1)]
    return round(chosen[1], 6), round(chosen[0], 6)


class Command(BaseCommand):
    help = 'Back up, wipe, and seed realistic city-wide Lucena CSWDO records across all features.'

    def add_arguments(self, parser):
        parser.add_argument('--execute', action='store_true', help='Actually wipe and seed the database.')
        parser.add_argument('--skip-backup', action='store_true', help='Skip pg_dump backup (only use if already backed up).')
        parser.add_argument('--pg-bin', default=r'C:\Program Files\PostgreSQL\18\bin')
        parser.add_argument('--admin-username', default='admin')
        parser.add_argument('--admin-password', default='admin')
        parser.add_argument('--staff-password', default='Cswdo@2026')
        parser.add_argument('--as-of', default=str(timezone.localtime(timezone.now(), ZoneInfo('Asia/Manila')).date()))
        parser.add_argument('--summary-out', default='output/citywide-seed-summary.json')

    def backup_database(self, directory, pg_bin):
        db = connection.settings_dict
        env = os.environ.copy()
        env['PGPASSWORD'] = db.get('PASSWORD') or ''
        host = db.get('HOST') or 'localhost'
        port = str(db.get('PORT') or 5432)
        user = db.get('USER') or ''
        name = db.get('NAME') or ''
        pg_dump = pg_bin / 'pg_dump.exe'
        if not pg_dump.exists():
            raise CommandError(f'pg_dump.exe not found at {pg_dump}')
        dump = directory / 'database.dump'
        args = [str(pg_dump), '--host', host, '--port', port, '--username', user, '--no-password', '--format=custom', '--file', str(dump), name]
        sslmode = (db.get('OPTIONS') or {}).get('sslmode')
        if sslmode:
            env['PGSSLMODE'] = sslmode
        res = subprocess.run(args, env=env, capture_output=True, text=True)
        if res.returncode != 0:
            raise CommandError(f'pg_dump failed: {res.stderr.strip()}')
        if not dump.exists() or dump.stat().st_size < 100:
            raise CommandError('Backup dump file is missing or unexpectedly small.')

        checksums = {'database.dump': hashlib.sha256(dump.read_bytes()).hexdigest()}
        if host in ('localhost', '127.0.0.1', '::1'):
            uploads_zip = directory / 'uploads.zip'
            with zipfile.ZipFile(uploads_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
                for label, root in [('media', Path(settings.MEDIA_ROOT)), ('private_media', Path(settings.PRIVATE_MEDIA_ROOT))]:
                    if root.exists():
                        for src in root.rglob('*'):
                            if src.is_file():
                                zf.write(src, str(Path(label) / src.relative_to(root)))
            checksums['uploads.zip'] = hashlib.sha256(uploads_zip.read_bytes()).hexdigest()

        (directory / 'checksums.json').write_text(json.dumps(checksums, indent=2), encoding='utf-8')
        (directory / 'metadata.json').write_text(
            json.dumps({'database': name, 'host': host, 'port': port, 'created_at': timezone.now().isoformat()}, indent=2),
            encoding='utf-8',
        )

    def make_pdf(self, obj, field_name, title, subtitle, lines=None):
        page_lines = [
            'CITY GOVERNMENT OF LUCENA',
            'City Social Welfare and Development Office (CSWDO)',
            '',
            title,
            subtitle,
            f'Date Issued / Recorded: {self.today.isoformat()}',
        ]
        if lines:
            page_lines.extend([''] + list(lines))
        content = ReportFileService._build_pdf_from_pages([page_lines])
        filename = f'cswdo_{obj._meta.model_name}_{obj.pk}_{field_name}.pdf'
        getattr(obj, field_name).save(filename, ContentFile(content), save=True)

    def store_avatar(self, user, color_rgb):
        initials = (user.first_name[:1] + user.last_name[:1]).upper() or user.username[:2].upper()
        png_bytes = avatar_png(initials, color_rgb)
        filename = f'profile_pictures/{user.username}.png'
        m.ProfilePicture.objects.update_or_create(
            user=user,
            defaults={'name': filename, 'content': png_bytes, 'content_type': 'image/png'},
        )
        user.profile_picture.name = filename
        user.save(update_fields=['profile_picture'])

    def create_user(self, username, password, first_name, last_name, role, office_source,
                    position, department, emp_id, email, seed_idx, is_superuser=False, is_staff=False, is_active=True):
        user = m.User(
            username=username,
            first_name=first_name,
            last_name=last_name,
            email=email,
            role=role,
            office_source=office_source,
            position=position,
            department=department,
            employee_id=emp_id[:20],
            phone_number=phone_for(seed_idx),
            address=f'{PUROKS[seed_idx % len(PUROKS)]}, Lucena City, Quezon',
            bio=f'{position} assigned to {department}, Lucena City.',
            is_superuser=is_superuser,
            is_staff=is_staff,
            is_active=is_active,
            deactivated_at=None if is_active else self.now - timedelta(days=45),
        )
        user.set_password(password)
        user.save()
        return user

    def handle(self, *args, **options):
        if connection.vendor != 'postgresql':
            raise CommandError('This reset and seed command requires PostgreSQL.')

        db = connection.settings_dict
        if not options['execute']:
            self.stdout.write(
                f'Dry run only. Target DB: {db.get("NAME")} @ {db.get("HOST") or "localhost"}:{db.get("PORT") or 5432}. '
                f'Pass --execute to back up, wipe, and seed realistic city-wide data.'
            )
            return

        self.today = date.fromisoformat(options['as_of'])
        self.now = timezone.make_aware(datetime.combine(self.today, time(9, 0)), ZoneInfo('Asia/Manila'))
        self.admin_username = options['admin_username']
        self.admin_password = options['admin_password']
        self.staff_password = options['staff_password']
        self.domains = json.loads((Path(__file__).resolve().parents[2] / 'sample_data' / 'developmental_domains.json').read_text(encoding='utf-8'))

        backup_dir = None
        if not options['skip_backup']:
            tag = 'render' if db.get('HOST') not in ('', None, 'localhost', '127.0.0.1', '::1') else 'local'
            backup_dir = settings.BASE_DIR / 'backups' / f'citywide_reset_{tag}_{timezone.now().strftime("%Y%m%d_%H%M%S")}'
            backup_dir.mkdir(parents=True, exist_ok=True)
            self.stdout.write(f'Backing up {db.get("NAME")} ({tag}) to {backup_dir}...')
            self.backup_database(backup_dir, Path(options['pg_bin']))
            self.stdout.write(self.style.SUCCESS(f'Backup complete: {backup_dir}'))

        old_uploads = []
        is_local = db.get('HOST') in ('', None, 'localhost', '127.0.0.1', '::1')
        if is_local:
            for root in [Path(settings.MEDIA_ROOT), Path(settings.PRIVATE_MEDIA_ROOT)]:
                if root.exists():
                    old_uploads.extend(str(p.resolve()) for p in root.rglob('*') if p.is_file())

        geo_path = settings.BASE_DIR / 'frontend/src/data/lucenaBarangays.json'
        geo = json.loads(geo_path.read_text(encoding='utf-8'))
        features = {f['properties']['brgy_name']: f for f in geo['features']}
        if len(features) != 33:
            raise CommandError(f'Expected 33 Lucena barangays in GeoJSON, found {len(features)}.')

        self.stdout.write('Wiping existing records and seeding city-wide Lucena CSWDO data...')
        with transaction.atomic():
            self.wipe_tables()
            self.seed_academic_years()
            self.seed_core_accounts()
            self.seed_barangays(features)
            self.seed_curriculum_guides()
            self.seed_centers_and_operations(features)
            self.seed_preopening_and_special_centers(features)
            self.seed_population_and_integration()
            self.seed_historical_data()
            self.seed_transfers()
            self.seed_notifications_and_logs()
            self.recompute_scores_and_analytics()
            connection.check_constraints()
            audit = self.verify_data_quality()

        if is_local:
            self.cleanup_orphaned_uploads(old_uploads)

        summary = {
            'database': db.get('NAME'),
            'host': db.get('HOST') or 'localhost',
            'reference_date': str(self.today),
            'academic_year': self.year.name,
            'backup_dir': str(backup_dir) if backup_dir else None,
            'counts': audit['counts'],
            'map_levels': audit['map_levels'],
            'accounts': {
                'admin': {'username': self.admin.username, 'password': self.admin_password, 'role': 'admin'},
                'staff': {'username': self.staff.username, 'password': self.staff_password, 'role': 'staff'},
                'cho': {'username': self.cho.username, 'password': self.staff_password, 'role': 'cho'},
                'planning': {'username': self.planning.username, 'password': self.staff_password, 'role': 'planning'},
                'featured_cdws': [
                    {'username': c.assigned_cdw.username, 'password': self.staff_password, 'cdc': c.name, 'barangay': c.barangay.name, 'status': c.accreditation_status}
                    for c in self.featured_centers + self.preopening_centers
                    if c.assigned_cdw
                ],
                'total_users': m.User.objects.count(),
            },
        }
        out_path = settings.BASE_DIR / options['summary_out']
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(summary, indent=2), encoding='utf-8')
        self.stdout.write(self.style.SUCCESS(
            f'City-wide realistic dataset committed! '
            f'Barangays: {audit["counts"]["Barangay"]}, CDCs: {audit["counts"]["CDC"]}, '
            f'Children: {audit["counts"]["Child"]}, Users: {audit["counts"]["User"]}. '
            f'Map levels: {audit["map_levels"]}. Summary: {out_path}'
        ))

    def wipe_tables(self):
        tables = [model._meta.db_table for model in apps.get_app_config('core').get_models()]
        tables += ['django_admin_log', 'django_session']
        quoted = ', '.join(connection.ops.quote_name(t) for t in tables)
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL lock_timeout = '20s'")
            cursor.execute(f'TRUNCATE TABLE {quoted} RESTART IDENTITY CASCADE')

    def seed_academic_years(self):
        start_year = self.today.year if self.today.month >= 6 else self.today.year - 1
        self.past_years = []
        for offset in [3, 2, 1]:
            sy = start_year - offset
            yr = m.AcademicYear.objects.create(
                name=f'{sy}-{sy + 1}',
                start_year=sy,
                end_year=sy + 1,
                start_date=date(sy, 6, 1),
                end_date=date(sy + 1, 5, 31),
                is_active=False,
            )
            self.past_years.append(yr)
        self.year = m.AcademicYear.objects.create(
            name=f'{start_year}-{start_year + 1}',
            start_year=start_year,
            end_year=start_year + 1,
            start_date=date(start_year, 6, 1),
            end_date=date(start_year + 1, 5, 31),
            is_active=True,
        )

    def seed_core_accounts(self):
        self.admin = self.create_user(
            self.admin_username, self.admin_password, 'Elena', 'Reyes', 'admin', 'cswdo',
            'City Social Welfare and Development Officer', 'CSWDO Administration',
            'CSWDO-001', 'elena.reyes@lucenacswdo.gov.ph', 1, is_superuser=True, is_staff=True,
        )
        self.staff = self.create_user(
            'cswdo.staff', self.staff_password, 'Miguel', 'Santos', 'staff', 'cswdo',
            'Social Welfare Officer II', 'ECCD Operations Division',
            'CSWDO-014', 'miguel.santos@lucenacswdo.gov.ph', 2,
        )
        self.cho = self.create_user(
            'cho.officer', self.staff_password, 'Maricel', 'Cruz', 'cho', 'cho',
            'City Health Nutrition Coordinator', 'City Health Office',
            'CHO-022', 'maricel.cruz@lucenacho.gov.ph', 3,
        )
        self.planning = self.create_user(
            'planning.officer', self.staff_password, 'Paolo', 'Ramos', 'planning', 'city_planning',
            'Planning Officer III', 'City Planning and Development Office',
            'CPDO-009', 'paolo.ramos@lucenaplanning.gov.ph', 4,
        )
        self.inactive_cdw = self.create_user(
            'cdw.lourdes', self.staff_password, 'Lourdes', 'Villanueva', 'cdw', 'cswdo',
            'Child Development Worker (Retired)', 'ECCD Field Services',
            'CDW-003', 'lourdes.villanueva@lucenacswdo.gov.ph', 5, is_active=False,
        )
        self.store_avatar(self.admin, (30, 64, 175))
        self.store_avatar(self.staff, (15, 118, 110))
        self.store_avatar(self.cho, (180, 83, 9))
        self.store_avatar(self.planning, (91, 33, 182))

    def seed_barangays(self, features):
        self.barangays = {}
        for name in sorted(features.keys()):
            self.barangays[name] = m.Barangay.objects.create(name=name, population_children_3_4=0)

    def seed_curriculum_guides(self):
        self.guide = m.CurriculumGuide.objects.create(
            title='Lucena ECCD Play-Based Learning Guide',
            school_year=self.year.name,
            learning_framework='National Early Learning Framework (NELF) and ELDS',
            description='City-wide early childhood curriculum guide focusing on holistic language, numeracy, motor, and socio-emotional development.',
            learning_domains=['physical', 'cognitive', 'language', 'socio_emotional'],
            weekly_focus='My Family, My Barangay, and Healthy Habits',
            required_activities='Morning circle, interactive storytelling, manipulative sorting, art station, and supervised outdoor play.',
            materials_guidance='Locally crafted storybooks, wooden blocks, picture cards, clay, and washable crayons.',
            assessment_guidance='Conduct structured weekly observations and update developmental checklists quarterly.',
            adaptation_guidance='Provide visual activity schedules, tactile materials, and extended response time for learners needing support.',
            status='active',
            created_by=self.staff,
        )
        self.make_pdf(
            self.guide, 'attachment', self.guide.title, f'Academic Year {self.year.name}',
            ['Prepared by CSWDO ECCD Operations Division for all Lucena City Child Development Centers.'],
        )
        m.CurriculumGuide.objects.create(
            title=f'ECCD Foundational Curriculum Guide ({self.past_years[-1].name})',
            school_year=self.past_years[-1].name,
            learning_framework='NELF and ELDS',
            description='Prior school year reference guide archived for historical curriculum tracking.',
            learning_domains=['physical', 'cognitive', 'language', 'socio_emotional'],
            status='archived',
            created_by=self.staff,
        )

    def seed_centers_and_operations(self, features):
        self.featured_names = ['Cotta', 'Gulang-gulang', 'Dalahican']
        self.preopening_ready_brgy = 'Ibabang Iyam'
        self.preopening_draft_brgy = 'Ransohan'
        self.expired_only_brgy = 'Barangay 11 (Pob.)'
        special_brgys = {self.preopening_ready_brgy, self.preopening_draft_brgy, self.expired_only_brgy}

        self.featured_centers = []
        self.operational_centers = []
        self.preopening_centers = []
        self.child_counter = 0
        self.cdw_counter = 10

        # Order: featured 3 first, then the other 27 operational barangays
        other_brgys = [name for name in sorted(self.barangays.keys()) if name not in self.featured_names and name not in special_brgys]
        ordered_operational = self.featured_names + other_brgys

        for idx, brgy_name in enumerate(ordered_operational):
            is_featured = idx < 3
            barangay = self.barangays[brgy_name]
            lat, lng = polygon_interior_point(features[brgy_name], offset_index=0)
            cdw_first = CDW_FIRST_NAMES[idx % len(CDW_FIRST_NAMES)].title()
            cdw_last = SURNAMES[(idx * 3 + 1) % len(SURNAMES)]
            slug = slugify(brgy_name)
            username = f'cdw.{slug}'
            cdw = self.create_user(
                username, self.staff_password, cdw_first, cdw_last, 'cdw', 'cswdo',
                'Child Development Worker', f'{brgy_name} Child Development Center',
                f'CDW-{100 + idx}', f'{username}@lucenacswdo.gov.ph', 20 + idx,
            )
            if is_featured:
                self.store_avatar(cdw, [(2, 132, 199), (217, 119, 6), (22, 163, 74)][idx])

            # Center capacity and target enrollment
            if idx == 0:  # Cotta: high coverage, healthy load
                capacity, sessions, enroll_count = 24, 1, 18
                accred_status, req_status = 'accredited', 'approved'
            elif idx == 1:  # Gulang-gulang: over-capacity showcase (22/18 = 122%)
                capacity, sessions, enroll_count = 18, 1, 22
                accred_status, req_status = 'accredited', 'under_evaluation'
            elif idx == 2:  # Dalahican: critical barangay gap showcase
                capacity, sessions, enroll_count = 20, 1, 10
                accred_status, req_status = 'accredited', 'needs_revision'
            else:
                tier = idx % 3
                capacity = [16, 18, 20][tier]
                sessions = 1
                enroll_count = [10, 8, 6][tier]
                accred_status, req_status = 'accredited', 'approved'

            center_name = f'{brgy_name} Child Development Center'
            building = ['barangay', 'owned', 'barangay', 'school'][idx % 4]
            center = m.CDC.objects.create(
                name=center_name,
                barangay=barangay,
                assigned_cdw=cdw,
                latitude=lat,
                longitude=lng,
                max_capacity=capacity,
                capacity_per_session=capacity,
                sessions_per_day=sessions,
                current_enrollment=0,
                address=f'{PUROKS[idx % len(PUROKS)]}, {brgy_name}, Lucena City, Quezon',
                contact_person=cdw.get_full_name(),
                contact_number=cdw.phone_number,
                email=f'cdc.{slug}@lucenacswdo.gov.ph',
                operating_days='Monday to Friday',
                operating_hours='08:00 AM - 11:00 AM',
                building_type=building,
                total_area=68.0 + (idx % 5) * 4,
                has_water_supply=True,
                has_sanitation=True,
                has_electricity=True,
                offers_preschool=True,
                has_feeding_program=True,
                has_health_services=True,
                total_staff=2,
                qualified_caregivers=1,
                volunteers=1,
                establishment_date=date(2020 + (idx % 4), 6, 1),
                registration_purpose='Community early childhood care and development services for children aged 3 to 4 years.',
                special_notes='Active barangay learning center monitored under CSWDO Lucena.' if idx != 1 else 'High enrollment demand; recommended for morning/afternoon session expansion.',
                is_accredited=True,
                accreditation_status=accred_status,
                license_number=f'LUC-GTO-{self.year.start_year}-{idx + 1:03d}',
                accreditation_date=self.today - timedelta(days=90 + (idx % 40)),
                license_expiry_date=self.today + timedelta(days=400 + (idx % 120)),
                accredited_by=self.admin,
                accreditation_notes='Compliant with ECCD Council accreditation standards.',
            )
            self.operational_centers.append(center)
            if is_featured:
                self.featured_centers.append(center)

            children = self.seed_children_for_center(center, cdw, idx, enroll_count, include_extra_statuses=is_featured)
            self.seed_center_staff_and_compliance(center, cdw, idx, req_status, detailed=is_featured)
            self.seed_center_care_and_programs(center, cdw, children, idx, detailed=is_featured)
            self.seed_center_reports(center, cdw, children, idx, detailed=is_featured)

    def seed_children_for_center(self, center, cdw, center_idx, enroll_count, include_extra_statuses=False):
        children = []
        extra_statuses = ['graduated', 'transferred', 'dropped', 'not_enrolled'] if include_extra_statuses else []
        total = enroll_count + len(extra_statuses)

        for n in range(total):
            self.child_counter += 1
            is_female = (self.child_counter % 2) == 0
            first = FEMALE_NAMES[(self.child_counter + center_idx) % len(FEMALE_NAMES)] if is_female else MALE_NAMES[(self.child_counter + center_idx) % len(MALE_NAMES)]
            surname = SURNAMES[(self.child_counter * 3 + center_idx) % len(SURNAMES)]
            mid_surname = SURNAMES[(self.child_counter * 5 + center_idx + 7) % len(SURNAMES)]
            mother_first = MOTHER_NAMES[(self.child_counter + center_idx) % len(MOTHER_NAMES)]
            father_first = FATHER_NAMES[(self.child_counter + center_idx) % len(FATHER_NAMES)]
            status = 'enrolled' if n < enroll_count else extra_statuses[n - enroll_count]
            age = 3 if (n % 2 == 0) else 4
            dob_month = 1 + ((self.child_counter + n) % 5)
            dob_day = 5 + ((self.child_counter * 3) % 20)
            dob = date(self.year.start_year - age, dob_month, dob_day)
            is_sn = include_extra_statuses and (n == 1)
            nutritional = 'underweight' if (include_extra_statuses and n == 0) else 'normal'

            child = m.Child.objects.create(
                cdc=center,
                barangay=center.barangay,
                academic_year=self.year,
                name=f'{first} {mid_surname[0]}. {surname}',
                first_name=first,
                middle_name=mid_surname,
                last_name=surname,
                sex='female' if is_female else 'male',
                date_of_birth=dob,
                age=age,
                place_of_birth='Lucena City, Quezon',
                complete_address=f'Block {(n % 8) + 1} Lot {(self.child_counter % 20) + 1}, {PUROKS[(n + center_idx) % len(PUROKS)]}, {center.barangay.name}, Lucena City',
                enrollment_date=(self.year.start_date + timedelta(days=(n * 2) % 30)) if status != 'not_enrolled' else None,
                current_status=status,
                father_name=f'{father_first} {surname}',
                mother_name=f'{mother_first} {mid_surname} {surname}',
                guardian_name=f'{mother_first} {surname}',
                guardian_relationship='Mother',
                contact_number=phone_for(1000 + self.child_counter),
                alternate_contact_number=phone_for(5000 + self.child_counter),
                occupation=OCCUPATIONS[(self.child_counter + center_idx) % len(OCCUPATIONS)],
                emergency_contact_person=f'{father_first} {surname}',
                emergency_contact_number=phone_for(9000 + self.child_counter),
                height=96 + (n % 8),
                weight=12.4 if nutritional == 'underweight' else 15.2 + (n % 4) * 0.6,
                blood_type=['O+', 'A+', 'B+', 'AB+'][n % 4],
                allergies='None reported',
                medical_conditions='None reported',
                immunization_status='complete' if (n % 4 != 0) else 'partial',
                nutritional_status=nutritional,
                health_remarks='Scheduled for nutrition monitoring.' if nutritional == 'underweight' else 'Cleared for regular classroom participation.',
                is_special_needs=is_sn,
                type_of_special_need='Speech and language support' if is_sn else '',
                areas_needing_support='Expressive vocabulary and peer communication' if is_sn else '',
                recommended_intervention='Guided storytelling, visual cues, and family home practice' if is_sn else '',
                special_needs_assessment_date=(self.today - timedelta(days=14)) if is_sn else None,
                special_needs_assessed_by=self.cho.get_full_name() if is_sn else '',
                follow_up_notes='Re-evaluate developmental milestones next quarter.' if is_sn else '',
            )
            children.append(child)

        # Add one aged-out alumni record on the first featured center
        if center_idx == 0:
            self.child_counter += 1
            m.Child.objects.create(
                cdc=center,
                barangay=center.barangay,
                academic_year=self.year,
                name='Joaquin M. Soriano',
                first_name='Joaquin',
                middle_name='Morales',
                last_name='Soriano',
                sex='male',
                date_of_birth=date(self.year.start_year - 6, 2, 10),
                age=6,
                place_of_birth='Lucena City, Quezon',
                complete_address=f'Purok Maligaya, {center.barangay.name}, Lucena City',
                enrollment_date=date(self.year.start_year - 2, 6, 12),
                current_status='aged_out',
                father_name='Renato Soriano',
                mother_name='Alma Soriano',
                guardian_name='Alma Soriano',
                guardian_relationship='Mother',
                contact_number=phone_for(7777),
                occupation='Office Clerk',
                emergency_contact_person='Renato Soriano',
                emergency_contact_number=phone_for(7778),
                health_remarks='Transitioned to Kindergarten.',
            )

        center.current_enrollment = m.Child.objects.filter(
            cdc=center, academic_year=self.year, current_status='enrolled',
        ).count()
        center.save(update_fields=['current_enrollment'])
        return children

    def seed_center_staff_and_compliance(self, center, cdw, idx, req_status, detailed=False):
        primary_staff = m.StaffProfile.objects.create(
            cdc=center,
            full_name=cdw.get_full_name(),
            role_type='cdw',
            linked_user=cdw,
            highest_education='bachelors',
            hire_date=date(2021 + (idx % 4), 6, 1),
            has_eccd_training=True,
            is_qualified=True,
            is_primary_caregiver=True,
            first_aid_certified=True,
            employment_status='active',
            recorded_by=self.staff,
            notes='Assigned lead Child Development Worker.',
        )
        m.StaffTrainingRecord.objects.create(
            staff_profile=primary_staff,
            cdc=center,
            title='ECCD Competency and Child First Aid Certification',
            training_type='eccd',
            provider='ECCD Council Region IV-A',
            completed_on=self.today - timedelta(days=95),
            valid_until=self.today + timedelta(days=365),
            hours=24,
            certificate_number=f'ECCD-IV-{self.year.start_year}-{center.pk:03d}',
            recorded_by=self.staff,
        )

        asst_first = FATHER_NAMES[(idx + 3) % len(FATHER_NAMES)]
        asst_last = SURNAMES[(idx * 2 + 5) % len(SURNAMES)]
        asst = m.StaffProfile.objects.create(
            cdc=center,
            full_name=f'{asst_first} {asst_last}',
            role_type='volunteer',
            linked_user=None,
            highest_education='vocational',
            hire_date=date(2023, 6, 15),
            has_eccd_training=True,
            is_qualified=True,
            is_primary_caregiver=False,
            first_aid_certified=(idx % 2 == 0),
            employment_status='active',
            recorded_by=self.staff,
            notes='Barangay-endorsed classroom volunteer assistant.',
        )
        if detailed:
            m.StaffTrainingRecord.objects.create(
                staff_profile=asst,
                cdc=center,
                title='Basic Pediatric First Aid and Emergency Response',
                training_type='first_aid',
                provider='Philippine Red Cross - Quezon Chapter',
                completed_on=self.today - timedelta(days=380),
                valid_until=self.today - timedelta(days=15),
                hours=16,
                certificate_number=f'PRC-QZ-{self.year.start_year}-{center.pk:03d}',
                recorded_by=self.staff,
            )
            if idx == 0:
                for st, label in [('on_leave', 'Maternity Leave Assistant'), ('inactive', 'Former Aide')]:
                    m.StaffProfile.objects.create(
                        cdc=center,
                        full_name=f'{MOTHER_NAMES[(idx + len(st)) % len(MOTHER_NAMES)]} {SURNAMES[(idx + len(label)) % len(SURNAMES)]}',
                        role_type='assistant',
                        highest_education='high_school',
                        hire_date=date(2022, 6, 1),
                        employment_status=st,
                        recorded_by=self.staff,
                        notes=f'Staff record marked {st.replace("_", " ")}.',
                    )

        m.StaffSchedule.objects.create(
            cdc=center,
            effective_from=self.year.start_date,
            effective_to=self.year.end_date,
            teacher_count=1,
            assistant_count=1,
            trained_adult_count=2,
            schedule_payload=[
                {'day': day, 'time': '08:00-11:00', 'staff': f'{primary_staff.full_name} and {asst.full_name}'}
                for day in ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
            ],
            notes='Regular morning session classroom coverage.',
            recorded_by=cdw,
        )

        # Compliance: Authority Document, Permit, Evaluation, Visit, Accreditation Request
        auth_doc = m.AuthorityDocument.objects.create(
            cdc=center,
            document_type='authority_to_operate',
            document_number=f'CSWDO-GTO-{self.year.start_year}-{center.pk:03d}',
            title=f'Grant to Operate — {center.name}',
            issued_on=center.accreditation_date,
            expires_on=center.license_expiry_date,
            notes='Verified operating authorization issued by CSWDO Lucena.',
            verified_by=self.admin,
        )
        if detailed:
            self.make_pdf(auth_doc, 'file', auth_doc.title, f'License No. {center.license_number}')

        permit = m.PermitRecord.objects.create(
            cdc=center,
            application_date=center.accreditation_date - timedelta(days=20),
            permit_type='initial',
            status='issued',
            issued_on=center.accreditation_date,
            expires_on=center.license_expiry_date,
            issued_by=self.admin,
            notes='Operating permit active and compliant with sanitation and fire clearance.',
        )
        if detailed:
            self.make_pdf(permit, 'inspection_report_file', f'Facility Inspection Report — {center.name}', 'Passed CSWDO and City Engineering inspection.')

        m.AnnualEvaluation.objects.create(
            cdc=center,
            school_year=self.year.name,
            evaluation_date=self.today - timedelta(days=15 + (idx % 10)),
            strengths='Strong parent participation, organized learning corners, and updated attendance monitoring.',
            stakeholder_inputs_summary='Barangay council and parent committee confirmed regular center operations.',
            areas_for_improvement='Expand outdoor sensory materials and sustain quarterly nutritional follow-ups.',
            readiness_status=['ready', 'progressing', 'needs_support'][idx % 3],
            evaluated_by=self.staff,
        )

        m.SupervisoryVisit.objects.create(
            cdc=center,
            visit_date=(self.today + timedelta(days=7)) if idx == 2 else (self.today - timedelta(days=6 + (idx % 14))),
            supervisor=self.staff,
            findings='Classroom routines, attendance logs, and child safety protocols inspected.',
            recommendations='Maintain updated immunization tracking and submit monthly progress narratives on schedule.',
            follow_up_due=self.today + timedelta(days=21),
            status=['completed', 'follow_up_needed', 'scheduled'][idx % 3],
        )
        if idx == 0:
            m.SupervisoryVisit.objects.create(
                cdc=center,
                visit_date=self.today - timedelta(days=45),
                supervisor=self.staff,
                findings='Follow-up inspection confirmed complete handwashing signage and safety kit restocking.',
                recommendations='No remaining action items.',
                follow_up_due=None,
                status='closed',
            )

        answers = {
            item['id']: {
                'compliance': 'yes' if (req_status == 'approved' or n % 4 != 0) else 'no',
                'remarks': 'Verified during CSWDO on-site accreditation inspection.',
            }
            for section in ACCREDITATION_CHECKLIST['sections']
            for n, item in enumerate(section['items'])
        }
        scores = compute_checklist_scores(answers)
        allowed = {f.name for f in m.AccreditationRequest._meta.fields}
        score_fields = {k: v for k, v in scores.items() if k in allowed}

        m.AccreditationRequest.objects.create(
            cdc=center,
            requested_by=cdw,
            status=req_status,
            remarks='Annual ECCD recognition application.' if req_status == 'approved' else 'Renewal assessment currently in review; existing operating grant remains active.',
            checklist_snapshot=ACCREDITATION_CHECKLIST,
            checklist_answers=answers,
            header_answers={
                'application_status': 'Renewal' if req_status != 'approved' else 'New application',
                'cdc_lc_name': center.name,
                'address': center.address,
                'email_address': center.email,
                'source_of_funds': ['Local Government Unit (LGU)'],
            },
            staff_evaluator=self.staff,
            staff_remarks='Documentation and learning environment reviewed by CSWDO monitoring team.',
            staff_evaluated_at=self.now - timedelta(days=10),
            admin_approver=self.admin if req_status == 'approved' else None,
            final_decision_at=(self.now - timedelta(days=8)) if req_status == 'approved' else None,
            admin_remarks='Accreditation approved and Grant to Operate issued.' if req_status == 'approved' else '',
            **score_fields,
        )

    def seed_center_care_and_programs(self, center, cdw, children, idx, detailed=False):
        enrolled = [c for c in children if c.current_status == 'enrolled']
        sample_children = enrolled[:4] if detailed else enrolled[:2]

        for n, child in enumerate(sample_children):
            m.ChildHealthRecord.objects.create(
                child=child,
                cdc=center,
                screening_date=self.today - timedelta(days=14 - n),
                checkup_type=['nutrition', 'general', 'dental', 'vision'][n % 4],
                conducted_by='nurse',
                conducted_by_name=self.cho.get_full_name(),
                height=child.height,
                weight=child.weight,
                immunization_status=child.immunization_status,
                nutritional_status=child.nutritional_status,
                health_findings='Advised nutritional monitoring and supplemental feeding.' if n == 0 and detailed else 'Healthy growth indicators within age expectations.',
                advice_given='Continue balanced meals, safe hydration, and routine barangay health center check-ups.',
                allergies=child.allergies,
                needs_referral=(n == 0 and detailed),
                referred_to='nutrition_worker' if (n == 0 and detailed) else '',
                referral_reason='Follow-up anthropometric assessment at Barangay Health Station.' if (n == 0 and detailed) else '',
                follow_up_needed=(n == 0 and detailed),
                follow_up_date=(self.today + timedelta(days=14)) if (n == 0 and detailed) else None,
                status=['verified', 'submitted', 'under_review', 'returned'][n % 4] if detailed else 'verified',
                recorded_by=cdw,
                verified_by=self.staff if (n == 0 or not detailed) else None,
                verified_on=(self.now - timedelta(days=3)) if (n == 0 or not detailed) else None,
                review_remarks='Please attach attending health worker confirmation.' if (detailed and n == 3) else '',
                medical_notes=f'Routine quarterly health screening for {child.name}.',
            )

            m.ChildAssessmentRecord.objects.create(
                child=child,
                cdc=center,
                assessment_date=self.today - timedelta(days=9),
                assessment_method='observation',
                domain='language',
                checklist_result='Developing' if (detailed and n == 1) else 'Age-appropriate participation',
                observation_notes='Actively engaged in group storytelling, color matching, and cooperative play.',
                follow_up_actions='Continue guided vocabulary and peer sharing activities.',
                assessed_by=cdw,
            )

            if detailed or n == 0:
                checklist = {
                    d['key']: [
                        {
                            'id': f"{d['key']}_{k + 1}",
                            'label': label,
                            'present': 'unable' if (detailed and (k + n) % 7 == 0) else 'present',
                            'comments': 'Observed during guided classroom activity.',
                        }
                        for k, label in enumerate(d['items'])
                    ]
                    for d in self.domains
                }
                domain_scores = {
                    key: {
                        'raw_score': sum(i['present'] == 'present' for i in items),
                        'unable_score': sum(i['present'] == 'unable' for i in items),
                        'total': len(items),
                        'percent': round(sum(i['present'] == 'present' for i in items) / len(items) * 100),
                    }
                    for key, items in checklist.items()
                }
                domain_scores['standard_score'] = [104, 82, 118, 92][n % 4]
                m.SpecialNeedsAssessment.objects.create(
                    child=child,
                    cdc=center,
                    assessed_by=cdw,
                    assessment_date=self.today - timedelta(days=10),
                    examiner_name=cdw.get_full_name(),
                    place_administered=center.name,
                    child_profile={
                        'child_name': child.name, 'sex': child.sex, 'date_of_birth': str(child.date_of_birth),
                        'address': child.complete_address, 'presently_studying': 'Yes', 'school_name': center.name,
                        'father_name': child.father_name, 'mother_name': child.mother_name,
                        'father_occupation': child.occupation, 'mother_occupation': 'Homemaker',
                        'siblings_count': '1', 'birth_order': '1',
                        'family_environment': 'Supportive household with active guardian involvement.',
                        'parent_stimulation': 'Daily storytelling and play.', 'home_environment': 'Safe indoor learning area.',
                    },
                    checklist=checklist,
                    domain_scores=domain_scores,
                    result=['no_concern', 'needs_monitoring', 'for_referral', 'needs_further_assessment'][n % 4] if detailed else 'no_concern',
                    status='draft' if (detailed and n == 3) else 'submitted',
                    submitted_on=None if (detailed and n == 3) else (self.now - timedelta(days=8)),
                    remarks='ECCD Checklist developmental screening completed by assigned CDW.',
                )

        # Extra health status diversity on first showcase center
        if idx == 0 and len(enrolled) >= 8:
            m.ChildHealthRecord.objects.create(
                child=enrolled[4], cdc=center, screening_date=self.today - timedelta(days=2),
                checkup_type='general', conducted_by='nurse', conducted_by_name=self.cho.get_full_name(),
                nutritional_status='normal', immunization_status='complete', status='draft',
                recorded_by=cdw, health_findings='Draft screening record pending weight verification.',
                medical_notes='Pending final anthropometric verification.',
            )
            for k, (nutr, imm) in enumerate([('severely_underweight', 'not_started'), ('overweight', 'unknown'), ('unknown', 'partial')]):
                m.ChildHealthRecord.objects.create(
                    child=enrolled[5 + k], cdc=center, screening_date=self.today - timedelta(days=5 + k),
                    checkup_type='nutrition', conducted_by='nurse', conducted_by_name=self.cho.get_full_name(),
                    nutritional_status=nutr, immunization_status=imm, status='submitted',
                    needs_referral=(nutr != 'unknown'), referred_to='nutrition_worker' if nutr != 'unknown' else '',
                    referral_reason='Referred to City Health Office nutrition clinic for dietary counseling.' if nutr != 'unknown' else '',
                    recorded_by=cdw, health_findings=f'Nutritional screening recorded as {nutr.replace("_", " ")}.',
                    medical_notes='Submitted for CSWDO health verification.',
                )

        # Safety, Physical Environment, Interactions
        m.EmergencyReadiness.objects.create(
            cdc=center,
            assessment_date=self.today - timedelta(days=12),
            has_first_aid_kit=True,
            first_aid_kit_checked_on=self.today - timedelta(days=12),
            fire_safety_equipment_available=(idx != 1),
            last_drill_date=self.today - timedelta(days=28),
            drills_this_year=2,
            emergency_contact_name=f'{center.barangay.name} Barangay Disaster Desk',
            emergency_contact_number=phone_for(300 + idx),
            notes='Quarterly emergency readiness and evacuation inspection logged.',
            assessed_by=self.staff,
        )

        if detailed:
            m.SafetyIncident.objects.create(
                cdc=center,
                child=enrolled[min(2, len(enrolled) - 1)],
                incident_date=self.today - timedelta(days=5),
                incident_type='injury',
                description='Minor scrape on knee during supervised outdoor play; cleaned and bandaged promptly.',
                action_taken='Applied first aid, documented incident log, and notified parent during dismissal.',
                status=['closed', 'monitoring', 'open'][idx],
                resolved_on=(self.today - timedelta(days=4)) if idx == 0 else None,
                reported_by=cdw,
            )

        m.ChildProtectionRecord.objects.create(
            cdc=center,
            review_date=self.today - timedelta(days=10),
            written_policy_available=True,
            staff_training_last_date=self.today - timedelta(days=85),
            parent_orientation_last_date=self.today - timedelta(days=25),
            case_status='none',
            notes='Annual child safeguarding policy review and authorized guardian pickup verification completed.',
            reviewed_by=self.staff,
        )
        if idx == 0:
            for c_status in ['monitoring', 'referred', 'closed']:
                m.ChildProtectionRecord.objects.create(
                    cdc=center,
                    review_date=self.today - timedelta(days=18),
                    written_policy_available=True,
                    case_opened=(c_status != 'closed'),
                    case_status=c_status,
                    external_referral_agency='CSWDO Child Protection Unit' if c_status == 'referred' else '',
                    notes=f'Confidential family welfare coordination record ({c_status}).',
                    reviewed_by=self.staff,
                )

        m.PhysicalEnvironmentAssessment.objects.create(
            cdc=center,
            assessment_date=self.today - timedelta(days=11),
            has_safe_water_supply=True,
            has_functional_sanitation=True,
            has_stable_electricity=True,
            classroom_area=center.total_area,
            building_type_observed=center.building_type,
            building_condition='minor_repairs' if idx == 1 else 'safe',
            handwashing_station_available=True,
            outdoor_play_area_available=True,
            outdoor_area_fenced=(idx != 1),
            proper_drainage=True,
            fire_safety_equipment_available=(idx != 1),
            notes='Recommend handrail reinforcement on front steps.' if idx == 1 else 'Classroom ventilation, lighting, and sanitation facilities in good condition.',
            assessed_by=self.staff,
        )

        m.InteractionObservation.objects.create(
            cdc=center,
            observation_date=self.today - timedelta(days=7),
            staff_child_interaction_rating=['supportive', 'developing', 'needs_support'][idx % 3] if detailed else 'supportive',
            child_child_interaction_rating='supportive',
            fairness_and_inclusion_observed=True,
            independence_support_observed=True,
            positive_behavior_guidance_observed=True,
            routines_and_transitions_supportive=(idx != 2),
            strengths='Warm teacher responsiveness, inclusive group play, and consistent positive reinforcement.',
            concerns='Add visual transition cues between play and snack periods.' if idx == 2 else 'No immediate concerns observed.',
            follow_up_actions='Share visual routine chart during next supervisory check-in.',
            notes='Morning circle and guided learning observation completed.',
            observed_by=self.staff,
        )

        # Curriculum
        m.CurriculumDistribution.objects.create(
            cdc=center,
            sent_by=self.staff,
            sent_at=self.now - timedelta(days=30),
            notes='Distributed printed learning modules and activity guides for the current academic year.',
        )
        plan = m.CurriculumPlan.objects.create(
            cdc=center,
            guide=self.guide,
            school_year=self.year.name,
            implementation_period=self.today.strftime('%B %Y'),
            curriculum_title=f'{center.barangay.name} Monthly Early Learning Plan',
            nelf_aligned=True,
            elds_aligned=True,
            play_based=True,
            learning_domains=self.guide.learning_domains,
            daily_schedule='08:00 Arrival & Greeting; 08:30 Story Circle; 09:00 Play Stations; 10:00 Nutritious Snack; 10:30 Music & Reflection',
            activity_areas_description='Reading nook, manipulative math corner, art table, and supervised outdoor play zone.',
            materials_used='Storybooks, counting blocks, flashcards, art paper, and crayons.',
            child_participation=f'{len(enrolled)} enrolled learners actively participating in small-group sessions.',
            special_needs_adaptations='Visual cues, paired peer support, and flexible pacing.',
            evidence_notes='Weekly classroom activity documentation attached.',
            parent_shared=True,
            status=['verified', 'under_review', 'returned'][idx % 3] if detailed else 'verified',
            recorded_by=cdw,
            submitted_on=self.now - timedelta(days=4),
            reviewed_by=self.staff if (not detailed or idx != 1) else None,
            reviewed_on=(self.now - timedelta(days=2)) if (not detailed or idx != 1) else None,
            review_remarks='Include additional home-based reading exercises for families.' if idx == 2 else '',
        )
        if detailed:
            self.make_pdf(plan, 'evidence_attachment', plan.curriculum_title, f'{center.name} — {plan.implementation_period}')
            if idx == 0:
                for p_status in ['draft', 'submitted']:
                    m.CurriculumPlan.objects.create(
                        cdc=center, guide=self.guide, school_year=self.year.name,
                        implementation_period='Upcoming Cycle',
                        curriculum_title=f'Next Quarter Early Literacy Plan ({p_status.title()})',
                        nelf_aligned=True, elds_aligned=True, play_based=True,
                        learning_domains=self.guide.learning_domains,
                        daily_schedule=plan.daily_schedule,
                        status=p_status, recorded_by=cdw,
                        submitted_on=self.now if p_status == 'submitted' else None,
                    )

        # Feeding Program, Seminars, Budget, SNP
        prog_status = ['active', 'on_hold', 'draft'][idx] if detailed else 'active'
        start_d = (self.today + timedelta(days=2)) if prog_status == 'draft' else (self.today - timedelta(days=8))
        program = m.FeedingProgram.objects.create(
            cdc=center,
            title=f'{center.barangay.name} Supplemental Feeding Cycle',
            created_by=cdw,
            start_date=start_d,
            target_feeding_days=10 if detailed else 5,
            budget_allocation=len(enrolled) * (10 if detailed else 5) * 30,
            target_beneficiaries=len(enrolled),
            status=prog_status,
            notes='Hot nutritious midday snacks coordinated with barangay nutrition scholars.',
        )
        for day_idx, day in enumerate(FeedingProgramService().build_schedule_dates(program)):
            if prog_status == 'draft' or day >= self.today:
                f_status = 'scheduled'
            elif detailed:
                f_status = ['completed', 'completed', 'missed', 'cancelled'][min(day_idx, 3)]
            else:
                f_status = 'completed'
            served = max(1, len(enrolled) - 1) if f_status == 'completed' else 0
            m.FeedingDay.objects.create(
                program=program,
                feeding_date=day,
                status=f_status,
                beneficiaries_served=served,
                attendance_count=served,
                meals_served=served,
                auto_generated=False,
                recorded_by=cdw if f_status != 'scheduled' else None,
                recorded_at=(self.now - timedelta(days=1)) if f_status != 'scheduled' else None,
                notes='Arroz caldo with malunggay and banana.' if f_status == 'completed' else f'Session marked {f_status}.',
            )
        if idx == 0:
            for p_st in ['completed', 'cancelled']:
                past_start = self.today - timedelta(days=50)
                past_start -= timedelta(days=past_start.weekday())
                p_extra = m.FeedingProgram.objects.create(
                    cdc=center, title=f'Prior Quarter Nutrition Cycle ({p_st.title()})',
                    created_by=cdw, start_date=past_start, target_feeding_days=2,
                    target_beneficiaries=len(enrolled), budget_allocation=900, status=p_st,
                    notes='Completed nutrition support cycle.' if p_st == 'completed' else 'Rescheduled due to typhoon class suspension.',
                )
                for off in range(2):
                    m.FeedingDay.objects.create(
                        program=p_extra, feeding_date=past_start + timedelta(days=off), status=p_st,
                        beneficiaries_served=len(enrolled) if p_st == 'completed' else 0,
                        attendance_count=len(enrolled) if p_st == 'completed' else 0,
                        meals_served=len(enrolled) if p_st == 'completed' else 0,
                        recorded_by=cdw, recorded_at=self.now - timedelta(days=45),
                    )

        seminar_specs = [
            ('completed', 'Positive Parenting and Early Literacy at Home'),
            ('scheduled', 'Balanced Nutrition and Child Growth Monitoring'),
            ('rescheduled', 'Home Safety and Disaster Preparedness for Families'),
            ('cancelled', 'Barangay Family Play and Storytelling Day'),
        ] if detailed else [('completed', 'Parent Orientation on Early Childhood Development')]

        for s_idx, (s_status, s_title) in enumerate(seminar_specs):
            m.ParentSeminar.objects.create(
                cdc=center,
                seminar_title=s_title,
                date_conducted=(self.today - timedelta(days=18)) if s_status == 'completed' else (self.today + timedelta(days=8 + s_idx * 4)),
                time_conducted=time(13, 30),
                venue=center.name,
                facilitator=self.staff.get_full_name(),
                participants_count=max(4, len(enrolled) - 2) if s_status == 'completed' else 0,
                topics='Responsive caregiving, child nutrition, and home learning habits.',
                materials='CSWDO Parent Effectiveness Service (PES) handout',
                remarks='Strong parent turnout and interactive Q&A.' if s_status == 'completed' else 'Coordinated with Barangay Committee on Family and Children.',
                status=s_status,
                recorded_by=cdw,
            )

        m.Budget.objects.create(
            cdc=center,
            year=self.today.year,
            source='LGU',
            amount=float(program.budget_allocation) + 18000.0,
            created_by=self.admin,
        )

        if detailed:
            m.SNP.objects.create(
                barangay=center.barangay,
                handled_by=self.staff,
                total_children=6 + idx,
                target_children=12,
                sessions_per_week=2,
                hours_per_session=2,
                orientation_date=self.today - timedelta(days=30),
                participants_identified=6 + idx,
                volunteers_involved=2,
                parent_orientation_count=6 + idx,
                certificate_issued=(idx == 0),
                is_active=(idx != 2),
                deleted_at=(self.now - timedelta(days=10)) if idx == 2 else None,
                notes=f'Supervised Neighborhood Play outreach supporting families in {center.barangay.name}.',
            )

    def seed_center_reports(self, center, cdw, children, idx, detailed=False):
        enrolled = [c for c in children if c.current_status == 'enrolled']
        count = len(enrolled)
        statuses = ['approved', 'submitted', 'under_review', 'needs_revision', 'rejected', 'draft']
        report_types = REPORT_TYPE_CHOICES if detailed else [
            ('cdc_monthly_report', 'CDC Monthly Report'),
            ('child_profile', 'Child Profile & Enrollment Report'),
        ]

        for n, (kind, label) in enumerate(report_types):
            definition = QUARTERLY_REPORT_DEFINITIONS.get(kind, {})
            fields = {
                f['key']: 0 if f.get('type') == 'number' else 'Activities implemented according to CSWDO monitoring standards.'
                for section in definition.get('sections', [])
                for f in section['fields']
            }
            fields.update(
                total_enrolled=count,
                male=sum(c.sex == 'male' for c in enrolled),
                female=sum(c.sex == 'female' for c in enrolled),
                new_enrollees=count,
                dropouts=0,
                age_3=sum(c.age == 3 for c in enrolled),
                age_4=sum(c.age == 4 for c in enrolled),
                average_attendance=f'{round((max(1, count - 1) / max(1, count)) * 100, 1)}%',
                absentee_rate=f'{round((1 / max(1, count)) * 100, 1)}%',
                total_children_assessed=min(count, 4),
                number_with_delay=1 if detailed else 0,
                number_normal=max(0, min(count, 4) - (1 if detailed else 0)),
                children_weighed=min(count, 4),
                children_measured=min(count, 4),
                nutrition_normal=max(0, min(count, 4) - (1 if detailed else 0)),
                nutrition_underweight=1 if detailed else 0,
                nutrition_severely_underweight=0,
                active_parents=max(1, count - 2),
                inactive_parents=min(2, count),
                building_status='Needs minor repairs' if idx == 1 else 'Safe',
                water_supply='Available',
                toilet_condition='Functional',
                emergency_exits='Clearly marked',
                first_aid_kit_availability='Available',
                chairs=str(center.max_capacity),
                tables='4',
            )
            period_type = 'monthly' if kind == 'cdc_monthly_report' else 'annual' if kind == 'cdc_annual_report' else 'quarterly'
            payload = {
                'fields': fields,
                'daycare_age_range': [3, 4],
                'report_meta': {'center_name': center.name, 'barangay_name': center.barangay.name, 'cdw_name': cdw.get_full_name()},
                'formData': {
                    'totalChildren': count, 'currentEnrollment': count, 'cdcName': center.name,
                    'barangay': center.barangay.name, 'district': 'Lucena City', 'address': center.address,
                    'contactPerson': center.contact_person, 'contactNo': center.contact_number,
                    'toddlers': 0, 'preschoolers': count, 'totalCaregivers': 1, 'totalVolunteers': 1,
                    'enrollmentCapacity': center.max_capacity, 'operatingDays': center.operating_days,
                    'hoursOpen': center.operating_hours, 'waterSource': 'Piped water', 'toiletType': 'Flush toilet',
                    'feedingProgram': 'Yes', 'remarks': 'Regular center monitoring submission.',
                    'firstName': cdw.first_name, 'lastName': cdw.last_name, 'sex': 'Female',
                    'email': cdw.email, 'mobileNo': cdw.phone_number,
                    'educationLevel': "Bachelor's Degree", 'eligibility': 'ECCD Certified',
                    'yearsAsWorker': 4, 'status': 'Active', 'sessionsPerDay': 1,
                    'hoursPerSession': 3, 'ageGroups': ['3', '4'], 'hoursInCenter': 4, 'withReferenceMaterials': 'Yes',
                },
                'period': {'label': f'Q{(self.today.month - 1) // 3 + 1} {self.today.year}'},
                'auto_calculated': {
                    'enrollment': count, 'capacity': center.effective_capacity,
                    'utilization': round(count / max(1, center.effective_capacity) * 100, 1),
                    'total_enrolled': count, 'current_enrollment': count, 'total_staff': 2,
                },
                'template_sections': [{
                    'title': 'Enrollment and Center Operations',
                    'autoText': f'{count} active enrolled children aged 3 to 4.',
                    'notes': f'Operational summary recorded as of {self.today.isoformat()}.',
                    'table': [['Enrolled Children', count], ['Capacity', center.max_capacity], ['Staff', 2]],
                }],
            }
            status = statuses[(n + idx) % len(statuses)] if detailed else 'approved'
            report = m.Report.objects.create(
                cdc=center,
                academic_year=self.year,
                submitted_by=cdw,
                report_type=kind,
                title=f'{center.barangay.name} — {label}',
                period_type=period_type,
                month=self.today.month if period_type == 'monthly' else 0,
                quarter=(self.today.month - 1) // 3 + 1,
                year=self.today.year,
                payload=payload,
                summary=f'{label} covering active enrollment, health monitoring, and center compliance for {center.name}.',
                status=status,
                is_complete=status not in ['draft', 'needs_revision'],
                is_on_time=(n % 4 != 0) if detailed else True,
                review_remarks='Please attach updated attendance summary.' if status == 'needs_revision' else ('Verified and approved by CSWDO.' if status == 'approved' else ''),
                staff_reviewed_by=self.staff if status in ['approved', 'rejected', 'needs_revision'] else None,
                staff_reviewed_on=(self.now - timedelta(days=2)) if status in ['approved', 'rejected', 'needs_revision'] else None,
                admin_reviewed_by=self.admin if status == 'approved' else None,
                admin_reviewed_on=(self.now - timedelta(days=1)) if status == 'approved' else None,
            )
            if detailed:
                ReportFileService.attach_generated_report_file(report)
                report.save()
                if kind == 'health_nutrition':
                    m.HealthNutrition.objects.create(report=report, total_children=min(count, 4), malnourished=1, normal=max(0, min(count, 4) - 1))
                if kind == 'facility_status':
                    m.Sanitation.objects.create(report=report, has_clean_water=True, has_toilet=True, waste_disposal=True)

        if detailed:
            if idx == 0:
                for leg_status in ['verified_by_staff', 'forwarded_to_admin']:
                    m.Report.objects.create(
                        cdc=center, academic_year=self.year, submitted_by=cdw,
                        report_type='facility_status',
                        title=f'{center.barangay.name} Facility Inspection Update ({leg_status.replace("_", " ").title()})',
                        period_type='quarterly', month=0, quarter=3, year=self.today.year,
                        status=leg_status, is_complete=True, is_on_time=True,
                        staff_reviewed_by=self.staff, staff_reviewed_on=self.now - timedelta(days=5),
                        payload={'fields': {'building_status': 'Safe'}, 'auto_calculated': {'enrollment': count}},
                        summary='Quarterly facility review progressing through CSWDO approval.',
                    )
            m.ReportDraft.objects.create(
                user=cdw, cdc=center, report_type='child_profile', period_type='quarterly',
                month=0, quarter=(self.today.month - 1) // 3 + 1, year=self.today.year, academic_year=self.year,
                title=f'{center.barangay.name} Quarterly Enrollment Update Draft',
                payload={'fields': {'total_enrolled': count}},
            )

    def seed_preopening_and_special_centers(self, features):
        # 1. Pre-Opening Complete (Ready for Inspection) in Ibabang Iyam
        brgy_ready = self.barangays[self.preopening_ready_brgy]
        lat, lng = polygon_interior_point(features[self.preopening_ready_brgy], offset_index=0)
        cdw_ready = self.create_user(
            'cdw.ibabang_iyam', self.staff_password, 'Clarissa', 'Panganiban', 'cdw', 'cswdo',
            'Proposed Child Development Worker', 'Ibabang Iyam Child Development Center',
            'CDW-201', 'cdw.ibabang_iyam@lucenacswdo.gov.ph', 81,
        )
        self.store_avatar(cdw_ready, (147, 51, 234))
        cdc_ready = m.CDC.objects.create(
            name='Ibabang Iyam Child Development Center',
            barangay=brgy_ready,
            assigned_cdw=cdw_ready,
            latitude=lat, longitude=lng,
            max_capacity=20, capacity_per_session=20, sessions_per_day=1,
            address='Purok Bagong Silang, Ibabang Iyam, Lucena City, Quezon',
            contact_person=cdw_ready.get_full_name(),
            contact_number=cdw_ready.phone_number,
            email='cdc.ibabang_iyam@lucenacswdo.gov.ph',
            operating_days='Monday to Friday', operating_hours='08:00 AM - 11:00 AM',
            building_type='barangay', total_area=70.0,
            has_water_supply=True, has_sanitation=True, has_electricity=True,
            offers_preschool=True,
            is_accredited=False, accreditation_status='under_review',
            registration_purpose='New barangay child development center prepared for CSWDO pre-opening inspection.',
        )
        self.preopening_centers.append(cdc_ready)

        pre_data = {
            'address': cdc_ready.address, 'contact_person': cdw_ready.get_full_name(), 'contact_number': cdw_ready.phone_number,
            'operating_days': 'Monday to Friday', 'operating_hours': '08:00 AM - 11:00 AM', 'capacity': '20',
            'staff_names': f'{cdw_ready.get_full_name()} (Lead CDW); Danilo Mercado (Barangay Volunteer Aide).',
            'qualifications': 'Bachelor of Early Childhood Education graduate with barangay endorsement.',
            'training': 'Completed ECCD orientation and pediatric first aid workshop.',
            'schedule': 'Monday to Friday, 07:30 AM to 11:30 AM including preparation and sanitation.',
            'classroom': '70 sq. m. well-ventilated classroom with child-sized tables, low shelves, and dual exits.',
            'play_area': 'Fenced 40 sq. m. outdoor activity courtyard adjacent to the barangay hall.',
            'utilities': 'Connected to Lucena City water line, child-height toilet, handwashing sink, and metered electricity.',
            'inspection': 'Pre-opening facility inspection scheduled with CSWDO and City Engineering Office.',
            'emergency_contacts': f'Ibabang Iyam Barangay Desk ({phone_for(901)}), Lucena CDRRMO (042-710-2111).',
            'evacuation': 'Escort children via marked exits to the barangay plaza assembly zone and verify attendance roster.',
            'first_aid': 'Stocked pediatric first aid cabinet maintained monthly by assigned CDW.',
            'child_protection': 'Authorized guardian pickup registry and CSWDO safeguarding referral protocol posted.',
            'illness': 'Isolate child comfortably under supervision, notify guardian immediately, and refer to BHS if needed.',
            'curriculum': 'NELF-aligned play-based literacy, numeracy, arts, and motor development modules.',
            'routine': 'Arrival, morning circle, guided play, nutritious snack, outdoor movement, and dismissal.',
            'nutrition': 'Weekly menu reviewed with Barangay Nutrition Scholar including allergy screening.',
            'assessment': 'Baseline ECCD checklist observation upon enrollment and quarterly progress reviews.',
            'families': 'Pre-enrollment parent orientation and monthly Parent Effectiveness Service sessions.',
            'inventory': 'Barangay Council resolution, floor plan, proposed staff credentials, and sanitary clearance.',
            'pending': 'Final CSWDO site validation signature.',
        }
        for section in SECTIONS:
            req = m.PreOpeningRequirement.objects.create(
                cdc=cdc_ready,
                section=section['key'],
                data={key: pre_data[key] for key, _, _ in section['fields']},
            )
            if section['key'] == 'documents':
                self.make_pdf(req, 'evidence', 'Pre-Opening Supporting Documents', cdc_ready.name)

        # Accreditation request (forwarded_to_admin) for ready pre-opening center
        template_req = m.AccreditationRequest.objects.filter(status='approved').first()
        allowed_req_fields = {f.name for f in m.AccreditationRequest._meta.fields}
        ready_scores = {k: v for k, v in compute_checklist_scores(template_req.checklist_answers).items() if k in allowed_req_fields}
        m.AccreditationRequest.objects.create(
            cdc=cdc_ready,
            requested_by=cdw_ready,
            status='forwarded_to_admin',
            remarks='Pre-opening requirements complete; endorsed by CSWDO staff for final Admin approval.',
            checklist_snapshot=ACCREDITATION_CHECKLIST,
            checklist_answers=template_req.checklist_answers,
            header_answers={'application_status': 'New application', 'cdc_lc_name': cdc_ready.name, 'address': cdc_ready.address, 'email_address': cdc_ready.email, 'source_of_funds': ['Local Government Unit (LGU)']},
            staff_evaluator=self.staff,
            staff_remarks='All pre-opening readiness sections verified.',
            staff_evaluated_at=self.now - timedelta(days=2),
            **ready_scores,
        )

        # 2. Pre-Opening Draft Center in Ransohan
        brgy_draft = self.barangays[self.preopening_draft_brgy]
        lat, lng = polygon_interior_point(features[self.preopening_draft_brgy], offset_index=0)
        cdw_draft = self.create_user(
            'cdw.ransohan', self.staff_password, 'Teresita', 'Ocampo', 'cdw', 'cswdo',
            'Proposed Child Development Worker', 'Ransohan Child Development Center',
            'CDW-202', 'cdw.ransohan@lucenacswdo.gov.ph', 82,
        )
        cdc_draft = m.CDC.objects.create(
            name='Ransohan Child Development Center',
            barangay=brgy_draft,
            assigned_cdw=cdw_draft,
            latitude=lat, longitude=lng,
            max_capacity=18, capacity_per_session=18, sessions_per_day=1,
            address='Purok Silangan, Ransohan, Lucena City, Quezon',
            contact_person=cdw_draft.get_full_name(),
            contact_number=cdw_draft.phone_number,
            email='cdc.ransohan@lucenacswdo.gov.ph',
            operating_days='Monday to Friday', operating_hours='08:00 AM - 11:00 AM',
            building_type='barangay', total_area=60.0,
            is_accredited=False, accreditation_status='pending',
            registration_purpose='Proposed community child development center currently completing setup requirements.',
        )
        self.preopening_centers.append(cdc_draft)
        m.PreOpeningRequirement.objects.create(
            cdc=cdc_draft,
            section='basic',
            data={'address': cdc_draft.address, 'contact_person': cdw_draft.get_full_name(), 'contact_number': cdw_draft.phone_number},
        )
        m.AccreditationRequest.objects.create(
            cdc=cdc_draft,
            requested_by=cdw_draft,
            status='draft',
            remarks='Initial center profile started; facility and safety documentation still in progress.',
            checklist_snapshot=ACCREDITATION_CHECKLIST,
            checklist_answers={},
            header_answers={'application_status': 'New application', 'cdc_lc_name': cdc_draft.name, 'address': cdc_draft.address},
        )

        # 3. Expired License Center in Barangay 11 (Pob.) + Active SNP Outreach
        brgy_exp = self.barangays[self.expired_only_brgy]
        lat, lng = polygon_interior_point(features[self.expired_only_brgy], offset_index=0)
        cdc_exp = m.CDC.objects.create(
            name='Barangay 11 Child Development Center',
            barangay=brgy_exp,
            assigned_cdw=None,
            latitude=lat, longitude=lng,
            max_capacity=20, capacity_per_session=20, sessions_per_day=1,
            address='Quezon Avenue Extension, Barangay 11 (Pob.), Lucena City',
            contact_person='Barangay 11 Social Services Committee',
            contact_number=phone_for(888),
            building_type='barangay', total_area=58.0,
            is_accredited=False, accreditation_status='expired',
            license_number=f'LUC-GTO-{self.year.start_year - 2}-011',
            accreditation_date=self.today - timedelta(days=430),
            license_expiry_date=self.today - timedelta(days=45),
            accredited_by=self.admin,
            special_notes='Operating permit expired; undergoing barangay hall renovation prior to renewal.',
        )
        m.PermitRecord.objects.create(
            cdc=cdc_exp,
            application_date=self.today - timedelta(days=450),
            permit_type='initial',
            status='expired',
            issued_on=self.today - timedelta(days=430),
            expires_on=self.today - timedelta(days=45),
            issued_by=self.admin,
            notes='Prior operating permit expired; renewal pending facility upgrade.',
        )
        m.PermitRecord.objects.create(
            cdc=cdc_ready,
            application_date=self.today - timedelta(days=14),
            permit_type='initial',
            status='under_review',
            notes='Initial permit application under review following pre-opening preparation.',
        )
        m.PermitRecord.objects.create(
            cdc=cdc_draft,
            application_date=self.today - timedelta(days=7),
            permit_type='initial',
            status='pending',
            notes='Awaiting completion of pre-opening checklist.',
        )
        m.PermitRecord.objects.create(
            cdc=self.featured_centers[1],
            application_date=self.today - timedelta(days=30),
            permit_type='temporary',
            is_temporary=True,
            status='temporary',
            issued_on=self.today - timedelta(days=25),
            expires_on=self.today + timedelta(days=60),
            issued_by=self.admin,
            notes='Temporary extension issued while annex handrail repair is finalized.',
        )
        # Cover remaining AccreditationRequest workflow statuses neatly on Barangay 11 & Ibabang Iyam
        extra_statuses = [
            ('submitted', cdc_exp, 'Submitted renewal packet awaiting CSWDO staff evaluation.'),
            ('evaluated_by_staff', cdc_ready, 'Evaluated by CSWDO staff and ready for administrative endorsement.'),
            ('not_yet_eligible', cdc_draft, 'Requires completed classroom safety inspection before endorsement.'),
            ('rejected', cdc_exp, 'Earlier renewal request returned due to incomplete renovation clearance.'),
        ]
        for st, target_cdc, remark in extra_statuses:
            assessed = st in ('evaluated_by_staff', 'not_yet_eligible', 'rejected')
            m.AccreditationRequest.objects.create(
                cdc=target_cdc,
                requested_by=target_cdc.assigned_cdw or self.staff,
                status=st,
                remarks=remark,
                checklist_snapshot=ACCREDITATION_CHECKLIST,
                checklist_answers=template_req.checklist_answers if st == 'evaluated_by_staff' else {},
                header_answers={'application_status': 'Renewal', 'cdc_lc_name': target_cdc.name, 'address': target_cdc.address},
                staff_evaluator=self.staff if assessed else None,
                staff_evaluated_at=(self.now - timedelta(days=6)) if assessed else None,
                staff_remarks=remark if assessed else '',
                admin_approver=self.admin if st == 'rejected' else None,
                final_decision_at=(self.now - timedelta(days=4)) if st == 'rejected' else None,
                admin_remarks='Resubmit once facility repairs are documented.' if st == 'rejected' else '',
            )

        m.SNP.objects.create(
            barangay=brgy_exp,
            handled_by=self.staff,
            total_children=14,
            target_children=18,
            sessions_per_week=2,
            hours_per_session=2,
            orientation_date=self.today - timedelta(days=20),
            participants_identified=14,
            volunteers_involved=3,
            parent_orientation_count=14,
            certificate_issued=False,
            is_active=True,
            notes='Interim Supervised Neighborhood Play sessions serving Barangay 11 families while center undergoes renewal.',
        )

    def seed_population_and_integration(self):
        # Build one truthful city-wide population basis covering all 33 Lucena barangays
        # with varied coverage levels: watch (good), elevated (moderate), critical (high gap)
        rows = []
        ordered_brgys = list(m.Barangay.objects.order_by('name'))
        pop_child_seq = 0

        for idx, brgy in enumerate(ordered_brgys):
            enrolled = [
                c for c in m.Child.objects.filter(
                    academic_year=self.year, barangay=brgy, current_status='enrolled', cdc__isnull=False,
                )
                if c.is_daycare_eligible(self.year)
            ]
            for child in enrolled:
                rows.append({
                    'name': child.name,
                    'date_of_birth': str(child.date_of_birth) if child.date_of_birth else '',
                    'age': child.age_for_academic_year(self.year),
                    'gender': child.sex,
                    'barangay': brgy.name,
                    'guardian_name': child.guardian_name,
                    'contact_number': child.contact_number,
                    'enrolled': True,
                })

            # Pick realistic coverage ratio per barangay so heatmap shows all 3 tiers clearly
            if brgy.name == 'Cotta':
                target_total = max(len(enrolled) + 3, round(len(enrolled) / 0.82))  # ~82% -> watch (green)
            elif brgy.name == 'Gulang-gulang':
                target_total = max(len(enrolled) + 12, round(len(enrolled) / 0.55))  # ~55% -> elevated (amber)
            elif brgy.name == 'Dalahican':
                target_total = max(len(enrolled) + 25, round(len(enrolled) / 0.24))  # ~24% -> critical (red)
            elif len(enrolled) == 0:
                target_total = 16  # 0% -> critical (red) for pre-opening / expired barangays
            else:
                ratio = [0.78, 0.52, 0.25][idx % 3]
                target_total = max(len(enrolled) + 2, min(32, round(len(enrolled) / ratio)))

            unenrolled_needed = max(0, target_total - len(enrolled))
            for k in range(unenrolled_needed):
                pop_child_seq += 1
                is_female = (pop_child_seq % 2) == 0
                first = FEMALE_NAMES[(pop_child_seq * 2 + idx) % len(FEMALE_NAMES)] if is_female else MALE_NAMES[(pop_child_seq * 2 + idx) % len(MALE_NAMES)]
                surname = SURNAMES[(pop_child_seq * 3 + idx + 2) % len(SURNAMES)]
                mid = SURNAMES[(pop_child_seq + idx + 9) % len(SURNAMES)]
                mother = MOTHER_NAMES[(pop_child_seq + idx) % len(MOTHER_NAMES)]
                age = 3 if (k % 2 == 0) else 4
                dob = date(self.year.start_year - age, 1 + (pop_child_seq % 5), 6 + (pop_child_seq % 18))
                rows.append({
                    'name': f'{first} {mid[0]}. {surname}',
                    'date_of_birth': str(dob),
                    'age': age,
                    'gender': 'female' if is_female else 'male',
                    'barangay': brgy.name,
                    'guardian_name': f'{mother} {surname}',
                    'contact_number': phone_for(20000 + pop_child_seq),
                    'enrolled': False,
                })

        # Create completed official request + current_basis submission
        completed_req = m.PopulationDataRequest.objects.create(
            title=f'City-Wide Children Population Census — AY {self.year.name}',
            purpose='Establish the validated barangay population baseline of children aged 3 to 4 for Lucena City ECCD planning.',
            instructions='Consolidate verified barangay household records from all 33 Lucena barangays.',
            period_start=self.year.start_date,
            period_end=date(self.year.start_year, 9, 30),
            due_date=self.today - timedelta(days=20),
            academic_year=self.year,
            assigned_to=self.cho,
            created_by=self.admin,
            status='completed',
            completed_at=self.now - timedelta(days=15),
        )

        self.current_submission = m.PopulationDataSubmission.objects.create(
            data_request=completed_req,
            submitted_by=self.cho,
            academic_year=self.year,
            title=f'Lucena City Validated Population Basis ({self.year.name})',
            description='Consolidated City Health Office household census of children aged 3 to 4 across all 33 Lucena City barangays.',
            status='received_by_cswdo',
            total_population=len(rows),
            total_records=len(rows),
            data_sources=33,
            data_payload={'rows': rows},
            barangay_breakdown=dict(Counter(r['barangay'] for r in rows)),
            gender_distribution=dict(Counter(r['gender'] for r in rows)),
            age_distribution=dict(Counter(str(r['age']) for r in rows)),
            processed_by_planning=self.planning,
            processed_on=self.now - timedelta(days=17),
            sent_to_cswdo_by=self.planning,
            sent_to_cswdo_on=self.now - timedelta(days=16),
            received_by_cswdo_on=self.now - timedelta(days=15),
        )

        csv_buf = io.StringIO()
        writer = csv.DictWriter(csv_buf, fieldnames=['name', 'date_of_birth', 'age', 'gender', 'barangay', 'guardian_name', 'contact_number'])
        writer.writeheader()
        for r in rows:
            writer.writerow({k: r.get(k, '') for k in writer.fieldnames})
        self.current_submission.data_file.save(
            f'lucena_population_basis_{self.year.start_year}.csv',
            ContentFile(csv_buf.getvalue().encode('utf-8')),
            save=True,
        )

        for action, st, actor, loc, msg in [
            ('submitted', 'submitted', self.cho, 'CHO', 'City-wide household census submitted by City Health Office.'),
            ('validated_by_planning', 'sent_to_cswdo', self.planning, 'City Planning', 'Validated barangay totals and forwarded to CSWDO.'),
            ('accepted_by_cswdo', 'received_by_cswdo', self.admin, 'CSWDO', 'Accepted and activated as current academic year population basis.'),
        ]:
            m.PopulationDataHistory.objects.create(
                submission=self.current_submission, action=action, status=st,
                acted_by=actor, message=msg, current_location=loc,
            )

        result = Integration.process_population_submission(self.current_submission.pk)
        if not result.get('success'):
            raise CommandError(f'Population integration failed: {result}')

        # Apply the validated city-wide basis to all operational centers
        for center in self.operational_centers:
            apply_basis(center.pk, self.current_submission.pk, center.assigned_cdw)

        # Update SNP recommendation statuses across priority barangays so all workflow states appear
        recs = list(m.SNPPlanningRecommendation.objects.filter(academic_year=self.year).order_by('-recommended_snp_enrollment', 'id'))
        rec_statuses = ['recommended', 'approved', 'in_progress', 'implemented', 'completed']
        for i, rec in enumerate(recs[:10]):
            rec.status = rec_statuses[i % len(rec_statuses)]
            rec.reviewed_by = self.admin if rec.status != 'recommended' else None
            rec.save(update_fields=['status', 'reviewed_by'])

        # Recurring schedule & additional realistic workflow requests / submissions
        m.PopulationRequestSchedule.objects.create(
            title='Quarterly Barangay Child Population Refresh',
            purpose='Keep Lucena City ECCD population denominators updated every quarter.',
            instructions='Submit verified household additions and age-group updates per barangay.',
            assigned_to=self.cho,
            created_by=self.admin,
            frequency='quarterly',
            next_period_start=date(self.year.end_year, 1, 1),
            due_days=14,
        )

        subset_rows = [r for r in rows if r['barangay'] in ('Cotta', 'Gulang-gulang', 'Dalahican')][:24]
        req_specs = [
            ('awaiting_submission', 'Q4 Supplemental Household Verification — Coastal Barangays', None),
            ('under_review', 'Mid-Year Population Update — District 1 Barangays', 'under_planning_review'),
            ('needs_revision', 'Poblacion Household Age-Group Clarification', 'returned_to_cho'),
            ('cancelled', 'Superseded Early Q3 Preliminary Extract', None),
        ]
        for r_idx, (r_status, r_title, sub_status) in enumerate(req_specs):
            req = m.PopulationDataRequest.objects.create(
                title=r_title,
                purpose='Support quarterly CSWDO enrollment planning and outreach targeting.',
                instructions='Verify complete birth dates and barangay assignments.',
                period_start=date(self.year.start_year, 10, 1),
                period_end=date(self.year.start_year, 12, 31),
                due_date=(self.today + timedelta(days=7)) if r_status == 'awaiting_submission' else (self.today - timedelta(days=4)),
                revision_due_date=(self.today + timedelta(days=5)) if r_status == 'needs_revision' else None,
                academic_year=self.year,
                assigned_to=self.cho,
                created_by=self.admin,
                status=r_status,
                cancellation_reason='Merged into the consolidated quarterly verification request.' if r_status == 'cancelled' else '',
            )
            if sub_status:
                sub = m.PopulationDataSubmission.objects.create(
                    data_request=req,
                    submitted_by=self.cho,
                    academic_year=self.year,
                    title=f'{r_title} — CHO Submission',
                    description='Supplemental barangay verification extract submitted for City Planning review.',
                    status=sub_status,
                    total_population=len(subset_rows),
                    total_records=len(subset_rows),
                    data_sources=3,
                    data_payload={'rows': subset_rows},
                    barangay_breakdown=dict(Counter(r['barangay'] for r in subset_rows)),
                    gender_distribution=dict(Counter(r['gender'] for r in subset_rows)),
                    age_distribution=dict(Counter(str(r['age']) for r in subset_rows)),
                    processed_by_planning=self.planning,
                    processed_on=self.now - timedelta(days=2),
                    revision_reason='incomplete_fields' if sub_status == 'returned_to_cho' else '',
                    revision_remarks='Please confirm complete birth dates for three newly registered households.' if sub_status == 'returned_to_cho' else '',
                    returned_to_cho_by=self.planning if sub_status == 'returned_to_cho' else None,
                    returned_to_cho_on=(self.now - timedelta(days=1)) if sub_status == 'returned_to_cho' else None,
                )
                m.PopulationDataHistory.objects.create(
                    submission=sub,
                    action='returned_to_cho' if sub_status == 'returned_to_cho' else 'under_review',
                    status=sub_status,
                    acted_by=self.planning,
                    message=sub.revision_remarks or 'Currently undergoing City Planning verification.',
                    current_location='CHO' if sub_status == 'returned_to_cho' else 'City Planning',
                )

        # Cover remaining PopulationDataSubmission workflow states cleanly
        extra_sub_states = [
            ('submitted', 'Barangay Market View Supplemental Extract'),
            ('received', 'Barangay Mayao Crossing Field Listing'),
            ('revised_by_cho', 'Revised Poblacion East Household Extract'),
            ('sent_to_cswdo', 'Validated District 2 Supplemental Listing'),
            ('rejected_by_admin', 'Unreconciled Duplicate Barangay Listing'),
        ]
        for st, title in extra_sub_states:
            processed = st not in ('submitted', 'received')
            forwarded = st in ('sent_to_cswdo', 'rejected_by_admin')
            sub = m.PopulationDataSubmission.objects.create(
                submitted_by=self.cho,
                academic_year=self.year,
                title=title,
                description='Supplemental population workflow submission.',
                status=st,
                total_population=len(subset_rows),
                total_records=len(subset_rows),
                data_sources=1,
                data_payload={'rows': subset_rows},
                barangay_breakdown=dict(Counter(r['barangay'] for r in subset_rows)),
                gender_distribution=dict(Counter(r['gender'] for r in subset_rows)),
                age_distribution=dict(Counter(str(r['age']) for r in subset_rows)),
                processed_by_planning=self.planning if processed else None,
                processed_on=(self.now - timedelta(days=3)) if processed else None,
                sent_to_cswdo_by=self.planning if forwarded else None,
                sent_to_cswdo_on=(self.now - timedelta(days=2)) if forwarded else None,
                revised_by_cho_on=(self.now - timedelta(days=1)) if st == 'revised_by_cho' else None,
                revision_reason='duplicate_records' if st == 'rejected_by_admin' else '',
                revision_remarks='Duplicate entries detected; reconcile against active census before resubmitting.' if st == 'rejected_by_admin' else '',
            )
            m.PopulationDataHistory.objects.create(
                submission=sub, action='workflow_update', status=st,
                acted_by=self.planning if processed else self.cho,
                message=f'Submission recorded with status: {sub.get_status_display()}.',
                current_location='CSWDO' if forwarded else ('City Planning' if processed else 'CHO'),
            )

        for log_status, msg in [
            ('partial', 'Supplemental import skipped 2 rows with missing birth dates; active baseline preserved.'),
            ('failed', 'Preliminary upload rejected due to unrecognized column header format.'),
        ]:
            m.DataIntegrationLog.objects.create(
                barangay=self.featured_centers[0].barangay,
                academic_year=self.year,
                integration_type='population_submission',
                status=log_status,
                affected_records_count=0,
                message=msg,
            )

    def seed_historical_data(self):
        # 3 prior academic years of archived population & approved enrollment reports for forecasting charts
        for idx, past_year in enumerate(self.past_years):
            years_ago = 3 - idx
            hist_rows = []
            for brgy in m.Barangay.objects.order_by('name'):
                curr_metric = m.BarangayPopulationMetrics.objects.filter(barangay=brgy, academic_year=self.year).first()
                base_pop = curr_metric.children_3_4 if curr_metric else 14
                hist_pop = max(8, base_pop - years_ago * 2)
                for k in range(hist_pop):
                    hist_rows.append({'barangay': brgy.name, 'age': 3 + (k % 2), 'gender': 'female' if k % 2 == 0 else 'male'})

            hist_sub = m.PopulationDataSubmission.objects.create(
                submitted_by=self.cho,
                academic_year=past_year,
                title=f'Lucena City Archived Population Basis ({past_year.name})',
                description=f'Validated historical population census archived for Academic Year {past_year.name}.',
                status='archived',
                total_population=len(hist_rows),
                total_records=len(hist_rows),
                data_sources=33,
                data_payload={'rows': hist_rows[:60]},
                barangay_breakdown=dict(Counter(r['barangay'] for r in hist_rows)),
                gender_distribution=dict(Counter(r['gender'] for r in hist_rows)),
                age_distribution=dict(Counter(str(r['age']) for r in hist_rows)),
                processed_by_planning=self.planning,
                sent_to_cswdo_by=self.planning,
                received_by_cswdo_on=timezone.make_aware(datetime(past_year.start_year, 9, 15, 9, 0), ZoneInfo('Asia/Manila')),
            )

            brgy_counts = Counter(r['barangay'] for r in hist_rows)
            for brgy in m.Barangay.objects.order_by('name'):
                c = brgy_counts[brgy.name]
                m.BarangayPopulationMetrics.objects.create(
                    barangay=brgy,
                    academic_year=past_year,
                    source_submission=hist_sub,
                    total_population=c,
                    children_3_5=c,
                    children_3_4=c,
                    male_population=c // 2,
                    female_population=c - (c // 2),
                    data_quality_score=100,
                )

            # Historical approved enrollment reports for featured + top 7 centers so forecasting has real multi-year trends
            for center in self.operational_centers[:10]:
                hist_enroll = max(2, center.current_enrollment - years_ago * 2)
                m.Report.objects.create(
                    cdc=center,
                    academic_year=past_year,
                    submitted_by=center.assigned_cdw,
                    report_type='child_profile',
                    title=f'{center.barangay.name} Annual Enrollment Summary ({past_year.name})',
                    period_type='monthly',
                    month=9,
                    quarter=3,
                    year=past_year.start_year,
                    status='approved',
                    is_complete=True,
                    is_on_time=True,
                    staff_reviewed_by=self.staff,
                    admin_reviewed_by=self.admin,
                    payload={
                        'daycare_age_range': [3, 4],
                        'formData': {'totalChildren': hist_enroll},
                        'period': {'label': f'September {past_year.start_year}'},
                        'auto_calculated': {'enrollment': hist_enroll, 'capacity': center.effective_capacity},
                    },
                    summary=f'Validated historical enrollment count for Academic Year {past_year.name}.',
                )

    def seed_transfers(self):
        # Create realistic transfer requests (pending, approved, declined) using children from featured centers
        source_center = self.featured_centers[0]
        dest_center = self.featured_centers[1]
        enrolled = list(m.Child.objects.filter(cdc=source_center, current_status='enrolled').order_by('pk')[:3])
        for child, st in zip(enrolled, ['pending', 'approved', 'declined']):
            reviewed = st != 'pending'
            m.ChildTransfer.objects.create(
                child=child,
                academic_year=self.year,
                from_cdc=source_center,
                to_cdc=dest_center,
                requested_by=dest_center.assigned_cdw,
                reviewed_by=self.admin if reviewed else None,
                status=st,
                reviewed_at=(self.now - timedelta(days=3)) if reviewed else None,
            )

    def seed_notifications_and_logs(self):
        notifs = [
            (self.admin, 'accreditation', 'Pre-Opening Application Ready for Final Approval',
             'Ibabang Iyam Child Development Center has completed all 6 pre-opening requirements and was endorsed by CSWDO Staff.'),
            (self.admin, 'population', 'City-Wide Population Basis Active',
             f'Lucena City Validated Population Basis ({self.year.name}) has been applied across all 33 barangays.'),
            (self.staff, 'report', 'Monthly and Quarterly Reports Awaiting Review',
             'New center monitoring reports from Gulang-gulang and Dalahican CDCs are ready for staff review.'),
            (self.cho, 'population', 'Household Age-Group Clarification Requested',
             'City Planning returned Poblacion Household Age-Group Clarification for birth date confirmation.'),
            (self.planning, 'population', 'District 1 Mid-Year Update Ready for Validation',
             'CHO submitted Mid-Year Population Update — District 1 Barangays for planning review.'),
            (self.featured_centers[0].assigned_cdw, 'report', 'Monthly Report Approved',
             'Cotta Child Development Center monthly monitoring report has been approved by CSWDO.'),
            (self.featured_centers[1].assigned_cdw, 'accreditation', 'Renewal Evaluation In Progress',
             'Gulang-gulang Child Development Center renewal assessment is under evaluation; temporary extension is active.'),
        ]
        for idx, (recipient, category, title, message) in enumerate(notifs):
            m.Notification.objects.create(
                user=recipient,
                source_key=f'cswdo_notice_{idx + 1}',
                category=category,
                priority='high' if idx in (0, 3) else 'medium',
                title=title,
                message=message,
                is_read=(idx % 3 == 0),
                read_at=(self.now - timedelta(hours=4)) if (idx % 3 == 0) else None,
            )

        for center in self.featured_centers:
            m.CDCAuditLog.objects.create(
                cdc=center,
                actor=self.admin,
                action='updated',
                summary=f'Verified accreditation, enrollment, and monitoring records for {center.name}.',
                field_changes={'accreditation_status': {'old': 'under_review', 'new': center.accreditation_status}},
            )
            m.ActivityLog.objects.create(
                actor=self.staff,
                actor_role='staff',
                action='monitoring_review',
                target_type='cdc',
                target_id=center.pk,
                summary=f'Completed quarterly supervisory review for {center.name}.',
                metadata={'cdc_id': center.pk, 'barangay': center.barangay.name},
            )

    def recompute_scores_and_analytics(self):
        for center in self.operational_centers:
            compute_performance_score(center)
            gap = Integration.get_current_gap_analysis(center.barangay, self.year)
            capacity = center.effective_capacity or center.max_capacity or 1
            enrollment_rate = round(center.current_enrollment / capacity * 100, 1)
            m.Analytics.objects.update_or_create(
                cdc=center,
                defaults={
                    'enrollment_rate': enrollment_rate,
                    'attendance_rate': 92.5,
                    'coverage_rate': float(gap.eligible_coverage_rate_3_4) if gap and gap.eligible_coverage_rate_3_4 is not None else 0.0,
                    'service_gap': float(gap.public_cdc_gap_children_3_4) if gap and gap.public_cdc_gap_children_3_4 is not None else 0.0,
                    'overcrowded': center.current_enrollment > capacity,
                },
            )

    def verify_data_quality(self):
        counts = {model.__name__: model.objects.count() for model in apps.get_app_config('core').get_models()}
        map_rows = shared_map_rows(self.year)
        if len(map_rows) != 33:
            raise CommandError(f'Expected 33 map rows, got {len(map_rows)}.')
        if any(not row['population']['has_current_basis'] for row in map_rows):
            raise CommandError('One or more barangays are missing validated population basis.')
        levels = dict(Counter(row['service_signal']['need_level'] for row in map_rows))
        for required_level in ('watch', 'elevated', 'critical'):
            if not levels.get(required_level):
                raise CommandError(f'Missing heatmap need level: {required_level}. Present: {levels}')

        # Verify enrollment counters match actual enrolled records
        for center in m.CDC.objects.all():
            actual = m.Child.objects.filter(cdc=center, academic_year=self.year, current_status='enrolled').count()
            if actual != center.current_enrollment:
                raise CommandError(f'Enrollment mismatch for {center.name}: field={center.current_enrollment}, actual={actual}')

        # Verify no forbidden dummy labels leaked into any user-facing text
        leaks = []
        for model in apps.get_app_config('core').get_models():
            for instance in model.objects.all():
                for field in model._meta.concrete_fields:
                    if not isinstance(field, (django_models.CharField, django_models.TextField)) or field.choices:
                        continue
                    val = getattr(instance, field.name)
                    if not val:
                        continue
                    lower = val.lower()
                    for bad in FORBIDDEN_TERMS:
                        if re.search(rf'(^|\b|\[){re.escape(bad)}(\b|\]|$)', lower):
                            leaks.append(f'{model.__name__}#{instance.pk}.{field.name}: matched "{bad}" in "{val[:80]}"')
                            break
        if leaks:
            raise CommandError(f'Forbidden dummy labels detected ({len(leaks)}): {leaks[:5]}')

        return {'counts': counts, 'map_levels': levels}

    def cleanup_orphaned_uploads(self, old_uploads):
        referenced = set()
        for model in apps.get_app_config('core').get_models():
            for field in model._meta.fields:
                if isinstance(field, django_models.FileField):
                    for instance in model.objects.exclude(**{field.name: ''}).exclude(**{field.name: None}):
                        uploaded = getattr(instance, field.name)
                        if uploaded:
                            try:
                                referenced.add(str(Path(uploaded.path).resolve()))
                            except Exception:
                                pass
        roots = [Path(settings.MEDIA_ROOT).resolve(), Path(settings.PRIVATE_MEDIA_ROOT).resolve()]
        for filename in old_uploads:
            src = Path(filename).resolve()
            if any(src.is_relative_to(r) for r in roots) and str(src) not in referenced and src.is_file():
                try:
                    src.unlink()
                except OSError:
                    pass
