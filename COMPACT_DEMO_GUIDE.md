# Local compact citywide demonstration

This dataset is fictional and is intended only for the local project. Nothing is deployed.

The initial run created 21 additional centers, giving 42 centers across all 33 barangays. The current 2026–2027 basis contains 747 children instead of 12,000. All 12,180 pre-existing child records were preserved. Coverage levels include 5 watch, 14 elevated and 14 critical barangays.

The current academic year has a small citywide child-population basis. Existing enrolled children are included in the new basis; existing population-only children, care records, submissions, centers and reports are retained. Previous current submissions are archived with planning snapshots using the application's normal population integration service. Older academic years remain available in history.

Every Lucena barangay has at least one map center. New markers are placed inside the matching local GeoJSON polygon, at approximate fictional locations rather than real facility addresses. Existing centers and their assignments are preserved, including empty, pre-opening, expired-license and application-review scenarios.

New centers contain enrolled children and other enrollment statuses, health screenings and referrals, developmental assessments, staff and training, schedules, safety reviews, curriculum plans, grants and permits, accreditation applications, feeding sessions, parent seminars, budgets, outreach and reports. Records include different review and completion statuses. The heatmap uses ordinary calculations against the small basis to show all three coverage levels.

## Try the demo

1. Reload the local browser page to clear previously cached responses.
2. Open the public map and inspect centers and coverage across all 33 barangays.
3. Use your existing administrator account for the private map, dashboards, population history, reports and accreditation workflows.
4. New dedicated CDW accounts are listed with their assigned barangays in `output/compact-demo-manifest.json`. Their initial local demo password is `SampleDemo!2026`. Existing account passwords are unchanged.
5. Sign in as a new CDW to explore the center's children, health records, assessments, feeding, seminars, curriculum and reports. Each worker has one assigned center.
6. Existing centers retain their previously selected population version so the population-update review/apply feature can still be demonstrated. Applying an update retains care records and flags missing children for review.

All measurements, evidence files and workflow decisions in the new dataset are fictional, not official records or clinical findings.

## Backup and verification

`output/compact-demo-backup-path.txt` identifies the pre-change PostgreSQL custom-format backup. Its directory contains `database.dump` and `manifest.json` with table counts and a SHA-256 checksum. The dump's archive list was checked with `pg_restore --list`. Existing media files were retained in place; the database dump alone does not include uploaded files.

`output/compact-demo-manifest.json` records actual population totals, new centers, archived source IDs and accounts. `output/compact-demo-verification.json` records integrity and role API checks.

With the local virtual environment and `DEBUG=True`:

```powershell
$env:DEBUG = 'True'
.\.venv\Scripts\python.exe manage.py verify_compact_system_demo
```

The seeder is `seed_compact_system_demo`. It refuses non-loopback databases and requires a matching, checksum-verified backup before executing. A second run detects the existing compact submission and changes nothing. Do not run demo seeders on the deployed system.
