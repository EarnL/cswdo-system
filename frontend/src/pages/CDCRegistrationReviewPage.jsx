import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import FilePreviewModal from '../components/FilePreviewModal';

const STATUS_BADGE = {
  pending_review: 'bg-amber-100 text-amber-800',
  needs_revision: 'bg-orange-100 text-orange-800',
  verified_by_staff: 'bg-sky-100 text-sky-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-rose-100 text-rose-800',
};

const PROGRAM_LABELS = {
  infants: 'Infants (0–11 mos)',
  toddlers: 'Toddlers (1–2 yrs)',
  prek1: 'Pre-K1 (3–3.11 yrs)',
  prek2: 'Pre-K2 (4–4.11 yrs)',
};

const generateTempPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = 'Cdw@';
  for (let i = 0; i < 8; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
};

const suggestCdwUsername = (reg) => {
  const base = (reg?.proposed_cdw_name || reg?.barangay_name || 'center')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 18);
  return `cdw_${base || 'new'}`;
};

const splitName = (fullName = '') => {
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { first_name: '', last_name: '' };
  if (parts.length === 1) return { first_name: parts[0], last_name: '' };
  return { first_name: parts.slice(0, -1).join(' '), last_name: parts[parts.length - 1] };
};

export default function CDCRegistrationReviewPage() {
  const role = localStorage.getItem('role') || 'staff';
  const isBarangay = role === 'barangay';
  const isStaff = role === 'staff';
  const isAdmin = role === 'admin';

  const [items, setItems] = useState([]);
  const [cdwUsers, setCdwUsers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [filterTab, setFilterTab] = useState(isAdmin ? 'verified_by_staff' : isStaff ? 'pending_review' : 'all');
  const [remarks, setRemarks] = useState('');
  const [cdwMode, setCdwMode] = useState('create');
  const [assignedCdw, setAssignedCdw] = useState('');
  const [newCdwForm, setNewCdwForm] = useState({
    username: '',
    email: '',
    first_name: '',
    last_name: '',
    password: '',
  });
  const [createdCredentials, setCreatedCredentials] = useState(null);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const requests = [api.get('/cdc-registrations/', { cache: false })];
      if (isAdmin) {
        requests.push(api.get('/users/', { cache: false }));
      }
      const [regRes, usersRes] = await Promise.all(requests);
      const list = Array.isArray(regRes.data) ? regRes.data : regRes.data?.results || [];
      setItems(list);
      setSelected((prev) => (prev ? list.find((item) => item.id === prev.id) || null : null));
      if (usersRes) {
        const allUsers = Array.isArray(usersRes.data) ? usersRes.data : usersRes.data?.results || [];
        setCdwUsers(allUsers.filter((u) => u.role === 'cdw' && u.is_active && !u.assigned_cdc));
      }
    } catch {
      setError('Unable to load CDC registration submissions.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const counts = useMemo(() => ({
    all: items.length,
    pending_review: items.filter((i) => i.status === 'pending_review').length,
    verified_by_staff: items.filter((i) => i.status === 'verified_by_staff').length,
    needs_revision: items.filter((i) => i.status === 'needs_revision').length,
    approved: items.filter((i) => i.status === 'approved').length,
  }), [items]);

  const visibleItems = useMemo(() => {
    if (filterTab === 'all') return items;
    return items.filter((i) => i.status === filterTab);
  }, [items, filterTab]);

  const openSubmission = (reg) => {
    setSelected(reg);
    setRemarks('');
    setMessage('');
    setError('');
    setCreatedCredentials(null);
    setCopiedCreds(false);
    setCdwMode('create');
    setAssignedCdw('');
    const { first_name, last_name } = splitName(reg.proposed_cdw_name || '');
    setNewCdwForm({
      username: suggestCdwUsername(reg),
      email: reg.proposed_cdw_email || '',
      first_name,
      last_name,
      password: generateTempPassword(),
    });
  };

  const runAction = async (endpoint, payload, successText, tempPasswordForDisplay = '') => {
    if (!selected) return;
    setActing(true);
    setError('');
    setMessage('');
    try {
      const res = await api.post(`/cdc-registrations/${selected.id}/${endpoint}/`, payload);
      setSelected(res.data);
      setRemarks('');
      setAssignedCdw('');
      if (res.data?.created_cdw_account) {
        setCreatedCredentials({
          ...res.data.created_cdw_account,
          password: tempPasswordForDisplay,
          cdc_name: res.data.approved_cdc_name || res.data.cdc_name,
        });
      }
      setMessage(successText);
      await loadData();
    } catch (err) {
      const data = err.response?.data;
      const firstErr =
        data?.error
        || data?.remarks
        || data?.assigned_cdw
        || data?.cdw_username
        || data?.cdw_password
        || (data && typeof data === 'object' ? Object.values(data).flat().join(' ') : '');
      setError(firstErr || 'Action could not be completed.');
    } finally {
      setActing(false);
    }
  };

  const handleDownload = async (regId, slot, filename) => {
    try {
      const res = await api.get(`/cdc-registrations/${regId}/file/${slot}/`, { responseType: 'blob', cache: false });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || `${slot}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Unable to download supporting document.');
    }
  };

  const tabs = isAdmin
    ? [
        ['verified_by_staff', 'Awaiting Approval', counts.verified_by_staff],
        ['pending_review', 'With Staff', counts.pending_review],
        ['approved', 'Approved', counts.approved],
        ['all', 'All', counts.all],
      ]
    : isStaff
      ? [
          ['pending_review', 'Pending Review', counts.pending_review],
          ['verified_by_staff', 'Forwarded to Admin', counts.verified_by_staff],
          ['needs_revision', 'Returned', counts.needs_revision],
          ['approved', 'Approved', counts.approved],
          ['all', 'All', counts.all],
        ]
      : [
          ['all', 'All Submissions', counts.all],
          ['pending_review', 'Pending', counts.pending_review],
          ['needs_revision', 'Needs Revision', counts.needs_revision],
          ['approved', 'Approved', counts.approved],
        ];

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0f4b94]">
            ECCD Guidelines Section 1.3 · Stage 1 Registration
          </p>
          <h1 className="mt-1 text-2xl font-black text-slate-950">
            {isBarangay ? 'Barangay CDC Registrations' : 'Barangay CDC Registration Review Queue'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isBarangay
              ? 'Track the status of Child Development Centers submitted by your Barangay to CSWDO.'
              : isStaff
                ? 'Verify Appendix A & B details and supporting documents submitted by Barangays, then forward to Admin.'
                : 'Review staff-verified Barangay CDC registrations, approve official registration, and assign a CDW.'}
          </p>
        </div>
        {isBarangay ? (
          <Link
            to="/barangay/register-cdc"
            className="rounded-xl bg-[#0f4b94] px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-[#0b3b76]"
          >
            + Register New CDC
          </Link>
        ) : null}
      </div>

      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{message}</div> : null}
      {error ? <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">{error}</div> : null}

      {/* Filter Tabs */}
      {!selected ? (
        <>
          <div className="flex flex-wrap gap-2">
            {tabs.map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterTab(key)}
                className={`rounded-xl px-4 py-2.5 text-xs font-black transition ${
                  filterTab === key
                    ? 'bg-[#0f4b94] text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label} <span className={`ml-1.5 rounded-full px-2 py-0.5 ${filterTab === key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'}`}>{count}</span>
              </button>
            ))}
          </div>

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading registrations...</div>
          ) : !visibleItems.length ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No CDC registration submissions in this view.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {visibleItems.map((reg) => {
                const summary = reg.essential_elements_summary || {};
                return (
                  <article key={reg.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-[#0f4b94]/40">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-400">REG-REQ-{String(reg.id).padStart(4, '0')}</span>
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${STATUS_BADGE[reg.status] || 'bg-slate-100 text-slate-700'}`}>
                          {reg.status_label}
                        </span>
                      </div>
                      <h2 className="mt-3 text-lg font-black text-slate-950">{reg.cdc_name}</h2>
                      <p className="mt-0.5 text-xs font-semibold text-slate-500">
                        Barangay {reg.barangay_name} · {reg.cdc_type_label}
                      </p>

                      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-xs">
                        <div>
                          <dt className="font-bold text-slate-400">Barangay Captain / Head</dt>
                          <dd className="mt-0.5 font-semibold text-slate-800">{reg.barangay_captain_name || 'Not specified'}</dd>
                        </div>
                        <div>
                          <dt className="font-bold text-slate-400">Essential Elements</dt>
                          <dd className="mt-0.5 font-black text-emerald-700">
                            {summary.yes_count ?? 0} / {summary.total ?? 10} YES ({summary.answered ?? 0} answered)
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <span className="text-[11px] text-slate-500">
                        Submitted by {reg.submitted_by_name}
                      </span>
                      <div className="flex items-center gap-2">
                        {isBarangay && reg.status === 'needs_revision' ? (
                          <Link
                            to={`/barangay/registrations/${reg.id}/edit`}
                            className="rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-black text-white"
                          >
                            Edit &amp; Resubmit
                          </Link>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openSubmission(reg)}
                          className="rounded-xl bg-[#0f4b94] px-4 py-2 text-xs font-black text-white hover:bg-[#0b3b76]"
                        >
                          Inspect Submission →
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Detailed Review Screen — Full Input -> Output Visibility */
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="text-sm font-black text-[#0f4b94] hover:underline"
          >
            ← Back to Registration Queue
          </button>

          <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
            <div className="space-y-5">
              {/* Appendix A Card */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4b94]">
                      Appendix A · Official Registration Form · REG-REQ-{String(selected.id).padStart(4, '0')}
                    </p>
                    <h2 className="mt-1 text-2xl font-black text-slate-950">{selected.cdc_name}</h2>
                    <p className="mt-0.5 text-sm text-slate-600">Barangay {selected.barangay_name} · {selected.address}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-black uppercase ${STATUS_BADGE[selected.status] || 'bg-slate-100'}`}>
                    {selected.status_label}
                  </span>
                </div>

                <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <div><dt className="text-xs font-bold text-slate-400">CDC Type</dt><dd className="mt-0.5 font-bold text-slate-900">{selected.cdc_type_label}</dd></div>
                  <div><dt className="text-xs font-bold text-slate-400">Barangay Captain / Head</dt><dd className="mt-0.5 font-bold text-slate-900">{selected.barangay_captain_name || 'Not recorded'}</dd></div>
                  <div><dt className="text-xs font-bold text-slate-400">Proposed CDW</dt><dd className="mt-0.5 font-bold text-slate-900">{selected.proposed_cdw_name || 'To be assigned by Admin'}</dd></div>
                  <div><dt className="text-xs font-bold text-slate-400">Date Established</dt><dd className="mt-0.5 font-bold text-slate-900">{selected.establishment_date || 'New Center'}</dd></div>
                  <div><dt className="text-xs font-bold text-slate-400">Capacity &amp; Area</dt><dd className="mt-0.5 font-bold text-slate-900">{selected.max_capacity} children · {selected.total_area || '—'} sq.m.</dd></div>
                  <div><dt className="text-xs font-bold text-slate-400">Contact</dt><dd className="mt-0.5 font-bold text-slate-900">{selected.contact_person || '—'} {selected.contact_number ? `(${selected.contact_number})` : ''}</dd></div>
                </dl>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-xs font-bold text-slate-400">Early Childhood Programs Offered</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(selected.programs_offered || []).map((key) => (
                      <span key={key} className="rounded-lg bg-sky-50 px-3 py-1 text-xs font-bold text-[#0f4b94] ring-1 ring-sky-200">
                        ✓ {PROGRAM_LABELS[key] || key}
                      </span>
                    ))}
                  </div>
                </div>
              </section>

              {/* Uploaded Proofs Card with Inline Preview */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4b94]">Submitted Supporting Documents</p>
                <h3 className="mt-0.5 text-lg font-black text-slate-900">Uploaded Proofs (1-Click Preview &amp; Download)</h3>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {[
                    { slot: 'endorsement', label: selected.cdc_type === 'public' ? 'Barangay Endorsement' : 'SEC Registration', filename: selected.endorsement_filename },
                    { slot: 'facility_photo', label: 'Facility / Classroom Photo', filename: selected.facility_photo_filename },
                    { slot: 'additional', label: 'Additional Proof', filename: selected.additional_document_filename },
                  ].map((doc) => (
                    <div key={doc.slot} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      <div>
                        <p className="text-xs font-black text-slate-800">{doc.label}</p>
                        <p className="mt-1 truncate text-xs text-slate-500" title={doc.filename || 'Not uploaded'}>
                          {doc.filename || 'Not uploaded'}
                        </p>
                      </div>
                      {doc.filename ? (
                        <div className="mt-3 flex gap-2">
                          <button
                            type="button"
                            onClick={() => setPreview({
                              url: `/cdc-registrations/${selected.id}/file/${doc.slot}/`,
                              filename: doc.filename,
                              title: `${selected.cdc_name} — ${doc.label}`,
                            })}
                            className="flex-1 rounded-lg bg-[#0f4b94] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0b3b76]"
                          >
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownload(selected.id, doc.slot, doc.filename)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <span className="mt-3 text-[11px] font-semibold text-slate-400">No file attached</span>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              {/* Appendix B / C Checklist Table */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4b94]">
                      {selected.cdc_type === 'public' ? 'Appendix B · Essential Elements Checklist' : 'Appendix C · Building & Safety Checklist'}
                    </p>
                    <h3 className="mt-0.5 text-lg font-black text-slate-900">Submitted Checklist Responses</h3>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800">
                    {selected.essential_elements_summary?.yes_count ?? 0} / {selected.essential_elements_summary?.total ?? 10} YES
                  </span>
                </div>
                <div className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
                  {(selected.essential_elements_summary?.items || []).map((item, idx) => (
                    <div key={item.id} className="flex flex-col gap-2 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          <span className="mr-1.5 font-black text-[#0f4b94]">{idx + 1}.</span>
                          {item.label}
                        </p>
                        {item.remarks ? <p className="mt-0.5 text-xs text-slate-500">Remarks: {item.remarks}</p> : null}
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-black uppercase ${
                          item.answer === 'yes'
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.answer === 'no'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {item.answer || 'Unanswered'}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Action Sidebar */}
            <aside className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-xs font-black uppercase tracking-wider text-slate-500">Review Notes &amp; History</p>
                <div className="mt-3 space-y-3 text-xs">
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="font-bold text-slate-500">Barangay Notes</p>
                    <p className="mt-1 text-slate-800">{selected.barangay_remarks || 'None'}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="font-bold text-slate-500">CSWDO Staff Remarks ({selected.staff_reviewer_name || 'Pending'})</p>
                    <p className="mt-1 text-slate-800">{selected.staff_remarks || 'Not yet reviewed'}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="font-bold text-slate-500">CSWDO Admin Remarks ({selected.admin_approver_name || 'Pending'})</p>
                    <p className="mt-1 text-slate-800">{selected.admin_remarks || 'No final decision yet'}</p>
                  </div>
                </div>
              </div>

              {selected.approved_cdc ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                  <p className="text-xs font-black uppercase text-emerald-800">Officially Registered</p>
                  <p className="mt-1 text-sm font-black text-emerald-950">{selected.approved_cdc_name}</p>
                  <p className="mt-1 text-xs text-emerald-800">
                    CDC record created and ready for Stage 2 Recognition / Accreditation.
                  </p>
                </div>
              ) : null}

              {isStaff && ['pending_review', 'needs_revision'].includes(selected.status) ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm font-black text-slate-900">CSWDO Staff Verification</p>
                  <textarea
                    rows="4"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Enter verification notes or explain what the Barangay needs to revise..."
                    className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <div className="mt-3 grid gap-2">
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => runAction('staff-verify', { remarks }, 'Registration verified and forwarded to CSWDO Admin.')}
                      className="rounded-xl bg-[#0f4b94] px-4 py-2.5 text-sm font-black text-white hover:bg-[#0b3b76] disabled:opacity-50"
                    >
                      Verify &amp; Forward to Admin
                    </button>
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => runAction('needs-revision', { remarks }, 'Registration returned to Barangay for revision.')}
                      className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-black text-white hover:bg-orange-700 disabled:opacity-50"
                    >
                      Return to Barangay
                    </button>
                  </div>
                </div>
              ) : null}

              {createdCredentials ? (
                <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-5 shadow-sm">
                  <p className="text-[11px] font-black uppercase tracking-wider text-emerald-800">
                    New CDW Account Created (Role Locked: CDW)
                  </p>
                  <p className="mt-1 text-sm font-black text-emerald-950">{createdCredentials.cdc_name}</p>
                  <div className="mt-3 space-y-1.5 rounded-xl border border-emerald-200 bg-white p-3 text-xs">
                    <p><span className="font-bold text-slate-500">Full Name:</span> <strong className="text-slate-900">{createdCredentials.full_name}</strong></p>
                    <p><span className="font-bold text-slate-500">Username:</span> <strong className="font-mono text-[#0f4b94]">{createdCredentials.username}</strong></p>
                    <p><span className="font-bold text-slate-500">Temporary Password:</span> <strong className="font-mono text-emerald-700">{createdCredentials.password}</strong></p>
                    {createdCredentials.email ? <p><span className="font-bold text-slate-500">Email:</span> <strong className="text-slate-900">{createdCredentials.email}</strong></p> : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const text = `CSWDO CDW Account Credentials\nCenter: ${createdCredentials.cdc_name}\nUsername: ${createdCredentials.username}\nTemporary Password: ${createdCredentials.password}`;
                      navigator.clipboard?.writeText?.(text);
                      setCopiedCreds(true);
                    }}
                    className="mt-3 w-full rounded-xl bg-emerald-700 px-3 py-2 text-xs font-black text-white hover:bg-emerald-800"
                  >
                    {copiedCreds ? '✓ Credentials Copied' : 'Copy Credentials for CDW'}
                  </button>
                </div>
              ) : null}

              {isAdmin && ['verified_by_staff', 'pending_review'].includes(selected.status) ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm font-black text-slate-900">CSWDO Admin Final Approval</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Approve CDC registration and provision the assigned CDW account in one step.
                  </p>

                  {/* 3-Mode CDW Provisioning Tabs */}
                  <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                    {[
                      ['create', 'Create CDW'],
                      ['existing', 'Existing CDW'],
                      ['later', 'Later'],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setCdwMode(key)}
                        className={`rounded-lg px-2 py-1.5 text-[11px] font-black transition ${
                          cdwMode === key ? 'bg-[#0f4b94] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {cdwMode === 'create' ? (
                    <div className="mt-3 space-y-2.5 rounded-xl border border-blue-200 bg-sky-50/50 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black uppercase text-[#0f4b94]">New CDW Account</span>
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-black text-violet-800">Role Locked: CDW</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={newCdwForm.first_name}
                          onChange={(e) => setNewCdwForm((p) => ({ ...p, first_name: e.target.value }))}
                          placeholder="First Name"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          value={newCdwForm.last_name}
                          onChange={(e) => setNewCdwForm((p) => ({ ...p, last_name: e.target.value }))}
                          placeholder="Last Name"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <input
                        type="text"
                        value={newCdwForm.username}
                        onChange={(e) => setNewCdwForm((p) => ({ ...p, username: e.target.value }))}
                        placeholder="CDW Username *"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                      />
                      <input
                        type="email"
                        value={newCdwForm.email}
                        onChange={(e) => setNewCdwForm((p) => ({ ...p, email: e.target.value }))}
                        placeholder="Official Email (optional)"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newCdwForm.password}
                          onChange={(e) => setNewCdwForm((p) => ({ ...p, password: e.target.value }))}
                          placeholder="Temp Password (min 8 chars) *"
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setNewCdwForm((p) => ({ ...p, password: generateTempPassword() }))}
                          className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                        >
                          Generate
                        </button>
                      </div>
                    </div>
                  ) : cdwMode === 'existing' ? (
                    <label className="mt-3 block">
                      <span className="text-xs font-bold text-slate-600">Select Available CDW</span>
                      <select
                        value={assignedCdw}
                        onChange={(e) => setAssignedCdw(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">Choose an unassigned CDW...</option>
                        {cdwUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.first_name || u.last_name ? `${u.first_name} ${u.last_name} (${u.username})` : u.username}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                      The CDC will be registered without an assigned CDW for now. Admin can create one later from Users &amp; Roles (Role locked to CDW).
                    </p>
                  )}

                  <textarea
                    rows="3"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Approval notes, revision instructions, or rejection reason..."
                    className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <div className="mt-3 grid gap-2">
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => {
                        const payload = { decision: 'approved', remarks };
                        if (cdwMode === 'create') {
                          payload.create_cdw_account = newCdwForm;
                        } else if (cdwMode === 'existing' && assignedCdw) {
                          payload.assigned_cdw = assignedCdw;
                        }
                        runAction(
                          'admin-decision',
                          payload,
                          cdwMode === 'create'
                            ? 'CDC officially registered and new CDW account created!'
                            : 'CDC officially registered and created!',
                          cdwMode === 'create' ? newCdwForm.password : '',
                        );
                      }}
                      className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {cdwMode === 'create' ? 'Approve, Register CDC & Create CDW' : 'Approve & Register CDC'}
                    </button>
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => runAction('needs-revision', { remarks }, 'Registration returned to Barangay for revision.')}
                      className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-black text-white hover:bg-orange-700 disabled:opacity-50"
                    >
                      Return to Barangay
                    </button>
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => runAction('admin-decision', { decision: 'rejected', remarks }, 'Registration rejected.')}
                      className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-black text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      Reject Registration
                    </button>
                  </div>
                </div>
              ) : null}
            </aside>
          </div>
        </div>
      )}

      <FilePreviewModal
        open={Boolean(preview)}
        url={preview?.url}
        filename={preview?.filename}
        title={preview?.title}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}
