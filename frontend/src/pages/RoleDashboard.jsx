import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import RoleLayout from '../components/RoleLayout';
import NotificationHighlights from '../components/NotificationHighlights';

const roleDescriptions = {
  staff: 'Monitor daycare centers, review CDW monitoring reports, and score accreditation requests.',
  cho: 'Manage and submit validated child population datasets for Lucena City.',
  planning: 'Review CHO population datasets and monitor barangay daycare coverage.',
};

const toList = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
};

const formatDate = (value) => {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
};

const reportStatusBadge = (status) => {
  const key = String(status || '').toLowerCase();
  const map = {
    submitted: { label: 'Submitted', cls: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' },
    under_review: { label: 'Under Review', cls: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200' },
    under_staff_review: { label: 'Under Review', cls: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200' },
    resubmitted: { label: 'Resubmitted', cls: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' },
    approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' },
    needs_revision: { label: 'Needs Revision', cls: 'bg-orange-50 text-orange-700 ring-1 ring-orange-200' },
    returned: { label: 'Returned', cls: 'bg-orange-50 text-orange-700 ring-1 ring-orange-200' },
    rejected: { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200' },
    draft: { label: 'Draft', cls: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200' },
  };
  return map[key] || { label: (status || 'Pending').replaceAll('_', ' '), cls: 'bg-slate-100 text-slate-600' };
};

const accreditationBadge = (status) => {
  const key = String(status || '').toLowerCase();
  const map = {
    submitted: { label: 'Awaiting Review', cls: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' },
    under_staff_review: { label: 'Scoring in Progress', cls: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200' },
    resubmitted: { label: 'Resubmitted', cls: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' },
    forwarded_to_admin: { label: 'Forwarded to Admin', cls: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200' },
    approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' },
    needs_revision: { label: 'Needs Revision', cls: 'bg-orange-50 text-orange-700 ring-1 ring-orange-200' },
  };
  return map[key] || { label: (status || 'Pending').replaceAll('_', ' '), cls: 'bg-slate-100 text-slate-600' };
};

function KpiCard({ label, value, hint, accent = 'blue', to }) {
  const accents = {
    blue: 'border-l-[#0f4b94] text-[#0f4b94]',
    emerald: 'border-l-emerald-600 text-emerald-700',
    amber: 'border-l-amber-500 text-amber-700',
    slate: 'border-l-slate-400 text-slate-800',
  };

  const inner = (
    <div className={`lgu-card h-full rounded-xl border border-slate-200 border-l-4 bg-white px-4 py-4 shadow-sm transition hover:border-slate-300 hover:shadow ${accents[accent]}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1.5 text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );

  return to ? <Link to={to} className="block">{inner}</Link> : inner;
}

const staffQuickLinks = [
  { label: 'Monitoring Reports', desc: 'Review & approve forms', to: '/staff/reports' },
  { label: 'Center Reports', desc: 'Monthly & annual summaries', to: '/staff/cdc-reports' },
  { label: 'Population & Map', desc: 'Heatmap & teacher ratios', to: '/staff/population-map' },
  { label: 'Service Coverage Gaps', desc: 'Underserved barangays', to: '/staff/service-gap-analytics' },
  { label: 'National Standards', desc: 'ECCD benchmark scores', to: '/staff/national-benchmark' },
  { label: 'ECCD Checklist Results', desc: '7-domain child development records', to: '/staff/operations/special-needs' },
];

function RoleDashboard({ role }) {
  const [loading, setLoading] = useState(role === 'staff');
  const [error, setError] = useState('');
  const [staffData, setStaffData] = useState({
    reports: [],
    accreditationRequests: [],
    snpPrograms: [],
    cdcs: [],
  });

  useEffect(() => {
    if (role !== 'staff') return undefined;

    let isMounted = true;

    async function loadStaffWorkspace() {
      setLoading(true);
      setError('');

      const results = await Promise.allSettled([
        api.get('/reports/'),
        api.get('/accreditation-requests/'),
        api.get('/snps/'),
        api.get('/cdcs/'),
      ]);

      if (!isMounted) return;

      const failedCount = results.filter((item) => item.status === 'rejected').length;
      if (failedCount === results.length) {
        setError('Unable to load staff dashboard data. Please refresh and try again.');
      }

      setStaffData({
        reports: results[0].status === 'fulfilled' ? toList(results[0].value.data) : [],
        accreditationRequests: results[1].status === 'fulfilled' ? toList(results[1].value.data) : [],
        snpPrograms: results[2].status === 'fulfilled' ? toList(results[2].value.data) : [],
        cdcs: results[3].status === 'fulfilled' ? toList(results[3].value.data) : [],
      });
      setLoading(false);
    }

    loadStaffWorkspace();

    return () => {
      isMounted = false;
    };
  }, [role]);

  const staffOverview = useMemo(() => {
    if (role !== 'staff') return null;

    const reports = staffData.reports || [];
    const accreditationRequests = staffData.accreditationRequests || [];
    const snpPrograms = staffData.snpPrograms || [];
    const cdcs = staffData.cdcs || [];

    const pendingReports = reports.filter((item) =>
      ['submitted', 'under_review', 'under_staff_review', 'resubmitted'].includes(String(item.status || '').toLowerCase())
    );
    const pendingAccreditations = accreditationRequests.filter((item) =>
      ['submitted', 'under_staff_review', 'resubmitted'].includes(String(item.status || '').toLowerCase())
    );
    const accreditedCdcs = cdcs.filter((item) => item.is_accredited);
    const activeSnps = snpPrograms.filter((item) => item.is_active);

    const sortedReports = [...reports].sort((a, b) => {
      const da = new Date(a.submitted_on || a.created_at || 0).getTime();
      const db = new Date(b.submitted_on || b.created_at || 0).getTime();
      return db - da;
    });

    return {
      totalReports: reports.length,
      pendingReportCount: pendingReports.length,
      pendingAccreditationCount: pendingAccreditations.length,
      totalAccreditationCount: accreditationRequests.length,
      pendingAccreditations: pendingAccreditations.slice(0, 4),
      activeCenters: cdcs.length,
      accreditedCenters: accreditedCdcs.length,
      accreditedPct: cdcs.length ? Math.round((accreditedCdcs.length / cdcs.length) * 100) : 0,
      activeSnps: activeSnps.length,
      recentReports: sortedReports.slice(0, 6),
    };
  }, [role, staffData]);

  if (role !== 'staff') {
    return (
      <RoleLayout role={role}>
        <div className="mx-auto max-w-6xl space-y-5">
          <section className="lgu-card rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0f4b94]">CSWDO Lucena City</p>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">Workspace Overview</h2>
            <p className="mt-1 text-sm text-slate-500">{roleDescriptions[role] || 'Your workspace is ready.'}</p>
          </section>
          <NotificationHighlights compact />
        </div>
      </RoleLayout>
    );
  }

  return (
    <RoleLayout role={role}>
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Clean Modern Header */}
        <section className="lgu-card rounded-2xl border border-slate-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0f4b94]">CSWDO Lucena City · Operations</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Staff Dashboard</h1>
              <p className="mt-1 text-sm text-slate-500">{roleDescriptions.staff}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to="/staff/reports"
                className="rounded-xl bg-[#0f4b94] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-900"
              >
                Review Reports
              </Link>
              <Link
                to="/staff/accreditation"
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
              >
                Accreditation Queue
              </Link>
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700 shadow-sm" role="alert">
            {error}
          </div>
        )}

        {/* 4 Focused Staff KPI Cards */}
        <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <KpiCard
            label="Reports Pending Review"
            value={loading ? '—' : staffOverview?.pendingReportCount ?? 0}
            hint={loading ? 'Loading...' : `${staffOverview?.totalReports ?? 0} total reports this period`}
            accent="amber"
            to="/staff/reports"
          />
          <KpiCard
            label="Accreditation Queue"
            value={loading ? '—' : staffOverview?.pendingAccreditationCount ?? 0}
            hint={loading ? 'Loading...' : `${staffOverview?.totalAccreditationCount ?? 0} total requests`}
            accent="blue"
            to="/staff/accreditation"
          />
          <KpiCard
            label="Accredited CDCs"
            value={loading ? '—' : `${staffOverview?.accreditedCenters ?? 0} / ${staffOverview?.activeCenters ?? 0}`}
            hint={loading ? 'Loading...' : `${staffOverview?.accreditedPct ?? 0}% of registered centers`}
            accent="emerald"
            to="/staff/daycare-centers"
          />
          <KpiCard
            label="Active SNP Programs"
            value={loading ? '—' : staffOverview?.activeSnps ?? 0}
            hint="Supervised Neighborhood Play"
            accent="slate"
            to="/staff/operations"
          />
        </section>

        {/* Main 2-Column Operational Workspace */}
        <section className="grid gap-5 xl:grid-cols-[1.45fr_0.95fr]">
          {/* Left: Actionable Queues */}
          <div className="space-y-5">
            {/* Recent Submitted Reports */}
            <div className="lgu-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Recent Monitoring Reports</h2>
                  <p className="text-xs text-slate-500">Latest submissions from Child Development Workers.</p>
                </div>
                <Link to="/staff/reports" className="text-xs font-semibold text-[#0f4b94] hover:underline">
                  View all &rarr;
                </Link>
              </div>

              <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
                {loading ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500">Loading recent reports...</div>
                ) : staffOverview?.recentReports?.length ? (
                  staffOverview.recentReports.map((report) => {
                    const badge = reportStatusBadge(report.status);
                    const cdcLabel = report.cdc_name || report.cdc?.name || 'Child Development Center';
                    const submittedLabel = formatDate(report.submitted_on || report.created_at);
                    return (
                      <Link
                        key={report.id}
                        to="/staff/reports"
                        className="flex flex-col gap-2 px-4 py-3 transition hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {report.title || 'Monitoring Report'}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {cdcLabel}{submittedLabel ? ` · ${submittedLabel}` : ''}
                          </p>
                        </div>
                        <span className={`w-fit shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </Link>
                    );
                  })
                ) : (
                  <div className="px-4 py-8 text-center text-xs text-slate-500">
                    No monitoring reports submitted for this period yet.
                  </div>
                )}
              </div>
            </div>

            {/* Accreditation Requests Awaiting Staff Scoring */}
            <div className="lgu-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Accreditation Evaluations</h2>
                  <p className="text-xs text-slate-500">Centers awaiting ECCD checklist evaluation by CSWDO Staff.</p>
                </div>
                <Link to="/staff/accreditation" className="text-xs font-semibold text-[#0f4b94] hover:underline">
                  Open queue &rarr;
                </Link>
              </div>

              <div className="mt-4">
                {loading ? (
                  <div className="rounded-xl border border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
                    Checking accreditation queue...
                  </div>
                ) : staffOverview?.pendingAccreditations?.length ? (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {staffOverview.pendingAccreditations.map((req) => {
                      const badge = accreditationBadge(req.status);
                      return (
                        <Link
                          key={req.id}
                          to="/staff/accreditation"
                          className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {req.cdc_name || `CDC Request #${req.id}`}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {req.barangay_name ? `${req.barangay_name} · ` : ''}
                              Submitted {formatDate(req.submitted_at || req.created_at) || 'recently'}
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-4 py-4 text-xs font-medium text-emerald-800">
                    All caught up — no accreditation requests currently awaiting staff evaluation.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Notices & Quick Links */}
          <div className="space-y-5">
            <NotificationHighlights title="Staff Notices" compact />

            <div className="lgu-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">Quick Access</h2>
              <p className="mt-0.5 text-xs text-slate-500">Jump directly to common monitoring tools.</p>
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
                {staffQuickLinks.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="group flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 transition hover:border-[#0f4b94]/40 hover:bg-blue-50/40"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 group-hover:text-[#0f4b94]">{item.label}</p>
                      <p className="text-xs text-slate-500">{item.desc}</p>
                    </div>
                    <span className="text-sm font-semibold text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#0f4b94]">
                      &rarr;
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </RoleLayout>
  );
}

export default RoleDashboard;
