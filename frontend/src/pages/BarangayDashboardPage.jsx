import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';

const statusBadge = {
  pending_review: 'bg-amber-100 text-amber-800',
  needs_revision: 'bg-orange-100 text-orange-800',
  verified_by_staff: 'bg-sky-100 text-sky-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-rose-100 text-rose-800',
};

export default function BarangayDashboardPage() {
  const [cdcs, setCdcs] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const barangayName = localStorage.getItem('selected_barangay_name') || 'Barangay LGU';
  const username = localStorage.getItem('username') || 'Barangay Official';

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      api.get('/cdcs/', { cache: false }),
      api.get('/cdc-registrations/', { cache: false }),
      api.get('/accreditation-requests/', { cache: false }),
    ])
      .then(([cdcRes, regRes, accRes]) => {
        if (!alive) return;
        setCdcs(Array.isArray(cdcRes.data) ? cdcRes.data : cdcRes.data?.results || []);
        setRegistrations(Array.isArray(regRes.data) ? regRes.data : regRes.data?.results || []);
        setRequests(Array.isArray(accRes.data) ? accRes.data : accRes.data?.results || []);
      })
      .catch(() => {
        if (alive) setError('Unable to load barangay dashboard summary right now.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, []);

  const pendingRegs = registrations.filter((r) => ['pending_review', 'verified_by_staff', 'needs_revision'].includes(r.status));
  const accreditedCount = cdcs.filter((c) => c.accreditation_status === 'accredited').length;
  const totalEnrolled = cdcs.reduce((sum, c) => sum + Number(c.current_enrollment || 0), 0);

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#1956a3]/20 bg-gradient-to-br from-[#0f4b94] via-[#1257ab] to-[#0a366c] p-6 text-white shadow-lg sm:p-8">
        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-sky-200">
              ECCD Guidelines Section 1.3 · Barangay LGU Portal
            </p>
            <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
              Barangay {barangayName} — Child Development Centers
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-sky-100">
              Welcome, <span className="font-bold text-white">{username}</span>. Register public Child Development Centers
              using official ECCD Appendix A &amp; B forms, track CSWDO verification, and monitor recognition results.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/barangay/register-cdc"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-black text-[#0f4b94] shadow-md transition hover:bg-sky-50"
            >
              + Register a Public CDC
            </Link>
            <Link
              to="/barangay/registrations"
              className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20"
            >
              Track Registrations
            </Link>
          </div>
        </div>
      </section>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">{error}</div>
      ) : null}

      {/* KPI Strip */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Registered CDCs', value: cdcs.length, sub: `Active in Barangay ${barangayName}`, tone: 'text-[#0f4b94]' },
          { label: 'Recognized / Accredited', value: accreditedCount, sub: 'With active ECCD Recognition', tone: 'text-emerald-700' },
          { label: 'Active Registrations', value: pendingRegs.length, sub: 'Pending review or revision', tone: 'text-amber-700' },
          { label: 'Total Enrolled Children', value: totalEnrolled, sub: 'Across barangay centers', tone: 'text-slate-900' },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{kpi.label}</p>
            <p className={`mt-2 text-3xl font-black ${kpi.tone}`}>{loading ? '—' : kpi.value}</p>
            <p className="mt-1 text-xs text-slate-500">{kpi.sub}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recent Registrations */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4b94]">Stage 1 · Registration</p>
              <h2 className="mt-0.5 text-lg font-black text-slate-900">Recent CDC Registration Submissions</h2>
            </div>
            <Link to="/barangay/registrations" className="text-xs font-bold text-[#0f4b94] hover:underline">
              View All →
            </Link>
          </div>
          {loading ? (
            <p className="py-6 text-sm text-slate-500">Loading registrations...</p>
          ) : !registrations.length ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
              <p className="text-sm font-semibold text-slate-700">No CDC registration requests submitted yet.</p>
              <p className="mt-1 text-xs text-slate-500">Submit Appendix A &amp; B to register a new Child Development Center.</p>
              <Link
                to="/barangay/register-cdc"
                className="mt-4 inline-flex rounded-xl bg-[#0f4b94] px-4 py-2 text-xs font-bold text-white"
              >
                Register a CDC
              </Link>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {registrations.slice(0, 4).map((reg) => (
                <div key={reg.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-slate-300">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-slate-400">REG-REQ-{String(reg.id).padStart(4, '0')}</p>
                      <h3 className="font-black text-slate-900">{reg.cdc_name}</h3>
                      <p className="mt-0.5 text-xs text-slate-500">{reg.cdc_type_label}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${statusBadge[reg.status] || 'bg-slate-100 text-slate-700'}`}>
                      {reg.status_label}
                    </span>
                  </div>
                  {reg.status === 'needs_revision' && (reg.staff_remarks || reg.admin_remarks) ? (
                    <p className="mt-2 rounded-lg bg-orange-50 px-3 py-2 text-xs font-medium text-orange-900">
                      Revision needed: {reg.admin_remarks || reg.staff_remarks}
                    </p>
                  ) : null}
                  <div className="mt-3 flex items-center justify-end gap-2">
                    {reg.status === 'needs_revision' ? (
                      <Link
                        to={`/barangay/registrations/${reg.id}/edit`}
                        className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Edit &amp; Resubmit
                      </Link>
                    ) : null}
                    <Link
                      to="/barangay/registrations"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
                    >
                      View Details
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Registered Centers & Recognition Status */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Stage 2 · Recognition</p>
              <h2 className="mt-0.5 text-lg font-black text-slate-900">Barangay CDCs &amp; Recognition Status</h2>
            </div>
            <Link to="/barangay/centers" className="text-xs font-bold text-[#0f4b94] hover:underline">
              Inspect All →
            </Link>
          </div>
          {loading ? (
            <p className="py-6 text-sm text-slate-500">Loading centers...</p>
          ) : !cdcs.length ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
              No registered Child Development Centers in this barangay yet.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {cdcs.map((cdc) => {
                const latestReq = requests.find((r) => r.cdc === cdc.id);
                return (
                  <div key={cdc.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-black text-slate-900">{cdc.name}</h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          CDW: {cdc.assigned_cdw_name || 'Unassigned'} · Enrolled: {cdc.current_enrollment || 0} / {cdc.effective_capacity || cdc.max_capacity}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${
                          cdc.accreditation_status === 'accredited'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {cdc.recognition_level || cdc.accreditation_status?.replaceAll('_', ' ') || 'Pending'}
                      </span>
                    </div>
                    {latestReq?.percentage ? (
                      <p className="mt-2 text-xs font-semibold text-[#0f4b94]">
                        Latest Evaluation: {Number(latestReq.percentage).toFixed(1)}% ({latestReq.eligibility_result})
                      </p>
                    ) : null}
                    <div className="mt-3 flex justify-end">
                      <Link
                        to="/barangay/centers"
                        className="rounded-lg bg-[#0f4b94] px-3 py-1.5 text-xs font-bold text-white"
                      >
                        View Table 2 Results &amp; Requirements
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
