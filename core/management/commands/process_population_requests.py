import time
from django.db import close_old_connections, connection
from django.core.management.base import BaseCommand, CommandError
from core.services.population_request_service import process_schedules, process_reminders


class Command(BaseCommand):
    help = 'Create due recurring population requests and send deduplicated deadline reminders.'

    def add_arguments(self, parser):
        parser.add_argument('--watch', action='store_true', help='Run continuously in a supervised worker process.')
        parser.add_argument('--interval-seconds', type=int, default=300)

    def handle(self, *args, **options):
        if options['interval_seconds'] < 30:
            raise CommandError('Use an interval of at least 30 seconds.')
        while True:
            if not connection.in_atomic_block:
                close_old_connections()
            try:
                count = process_schedules()
                process_reminders()
                self.stdout.write(self.style.SUCCESS(f'Created {count} requests; reminders updated.'))
            except Exception:
                if not options['watch']:
                    raise
                # Do not write connection credentials or population data to worker logs.
                self.stderr.write('Population processing failed; retrying at the next interval. Check the server configuration.')
            finally:
                if not connection.in_atomic_block:
                    close_old_connections()
            if not options['watch']:
                return
            try:
                time.sleep(options['interval_seconds'])
            except KeyboardInterrupt:
                self.stdout.write('Population worker stopped.')
                return
