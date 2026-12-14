import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../api';
import FilePreviewModal from '../components/FilePreviewModal';
import { requirementLink } from '../utils/accreditationRequirements';

const inputStyle = 'mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 transition focus:border-[#0f4b94] focus:outline-none focus:ring-2 focus:ring-[#0f4b94]/20';

const errorText = (error) => {
  const data = error.response?.data;
  if (typeof data === 'string') return 'Unable to save. Please try again.';
  return data
    ? Object.entries(data).map(([key, value]) => `${key === 'detail' ? '' : `${key}: `}${Array.isArray(value) ? value.join(' ') : value}`).join(' ')
    : 'Unable to connect. Please try again.';
};

export default function AccreditationRequirementsPage({ review = false }) {
  const { cdcId, section } = useParams();
  const [centers, setCenters] = useState([]);
  const [selectedId, setSelectedId] = useState(cdcId || '');
  const [workspace, setWorkspace] = useState(null);
  const [values, setValues] = useState({});
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const active = workspace?.sections?.find((item) => item.key === section);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setWorkspace(null);
    setError('');
    setMessage('');
    setFile(null);
    setDirty(false);

    async function load() {
      try {
        let id = cdcId || selectedId;
        if (!cdcId) {
          const response = await api.get('/cdcs/', { params: { assigned_to_me: true }, cache: false });
          const assigned = Array.isArray(response.data) ? response.data : response.data.results || [];
          if (!alive) return;
          setCenters(assigned);
          id = id || assigned[0]?.id;
          setSelectedId(id || '');
        }
        if (!id) {
          if (alive) setWorkspace(null);
          return;
        }
        const response = await api.get(`/cdcs/${id}/pre-opening/`, { cache: false });
        if (!alive) return;
        setWorkspace(response.data);
        setValues(response.data.sections.find((item) => item.key === section)?.data || {});
      } catch (failure) {
        if (alive) setError(errorText(failure));
      } finally {
        if (alive) setLoading(false);
      }
    }

    load();
    return () => { alive = false; };
  }, [cdcId, selectedId, section]);

  useEffect(() => {
    const warn = (event) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const leave = (event) => {
    if (dirty && !window.confirm('Leave without saving your changes?')) {
      event.preventDefault();
    }
  };

  const toggleCheckboxOption = (fieldKey, option) => {
    setValues((prev) => {
      const current = Array.isArray(prev[fieldKey]) ? prev[fieldKey] : [];
      const next = current.includes(option)
        ? current.filter((item) => item !== option)
        : [...current, option];
      return { ...prev, [fieldKey]: next };
    });
    setDirty(true);
  };

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const payload = new FormData();
      payload.append('data', JSON.stringify(values));
      if (file) payload.append('evidence', file);
      await api.put(`/cdcs/${workspace.cdc.id}/pre-opening/${section}/`, payload);
      const response = await api.get(`/cdcs/${workspace.cdc.id}/pre-opening/`, { cache: false });
      setWorkspace(response.data);
      setValues(response.data.sections.find((item) => item.key === section)?.data || {});
      setDirty(false);
      setFile(null);
      setMessage('Requirement section saved. CSWDO Staff and Admin will see your checklist and uploaded file directly on review.');
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setSaving(false);
    }
  }

  async function download(key, filename) {
    try {
      const response = await api.get(`/cdcs/${workspace.cdc.id}/pre-opening/${key}/`, { responseType: 'blob', cache: false });
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Unable to download the file. Please try again.');
    }
  }

  if (loading) return <p role="status" className="p-8 text-slate-600">Loading ECCD recognition requirements…</p>;
  if (error && !workspace) {
    return (
      <div role="alert" className="rounded-xl bg-rose-50 p-6 text-rose-800">
        {error}
        <button type="button" className="ml-4 font-bold underline" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }
  if (!workspace) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-black text-slate-900">No center assigned yet</h1>
        <p className="mt-2 text-sm text-slate-600">
          Ask CSWDO Admin to assign your Child Development Center after Barangay Registration is approved.
        </p>
      </div>
    );
  }
  if (section && !active) {
    return (
      <div className="p-8">
        Requirement section not found.{' '}
        <Link className="font-bold text-[#0f4b94] underline" to="/cdw/accreditation-requirements">Back to requirements</Link>
      </div>
    );
  }

  const live = workspace.live_evidence || {};

  return (
    <main className="mx-auto max-w-5xl space-y-6 pb-12">
      {/* Modern Header Card */}
      <header className="relative overflow-hidden rounded-2xl border border-[#1956a3]/20 bg-gradient-to-br from-[#0f4b94] via-[#1257ab] to-[#0b3b76] p-6 text-white shadow-md sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-200">
              {active?.eccd_ref || 'ECCD Council Guidelines · Stage 2 Recognition MOV Portfolio'}
            </p>
            <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
              {active?.title || 'Accreditation & Recognition Requirements'}
            </h1>
            <p className="mt-1.5 text-sm font-semibold text-sky-100">
              {workspace.cdc.name} · Barangay {workspace.cdc.barangay}
              {workspace.cdc.registration_number ? ` · ${workspace.cdc.registration_number}` : ''}
            </p>
            <p className="mt-2 max-w-2xl text-xs leading-5 text-sky-100/90 sm:text-sm">
              {active?.description || 'Complete each structured ECCD checklist and upload actual documentary proofs (PDF, JPG, or PNG). CSWDO Staff and Admin review these directly alongside the 210-item evaluation tool.'}
            </p>
          </div>
          {!active ? (
            <div className="rounded-2xl bg-white/15 px-5 py-3 text-right backdrop-blur">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-100">MOV Readiness</p>
              <p className="text-3xl font-black text-white">{workspace.readiness}%</p>
              <p className="text-xs text-sky-100">{workspace.completedCount} of {workspace.groups.length} sections</p>
            </div>
          ) : null}
        </div>

        {!active ? (
          <div className="mt-5">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-emerald-400 transition-all duration-300" style={{ width: `${workspace.readiness}%` }} />
            </div>
          </div>
        ) : null}

        {!cdcId && centers.length > 1 ? (
          <label className="mt-4 block text-xs font-bold text-sky-100">
            Select Center
            <select
              className="mt-1 w-full max-w-md rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-sm font-semibold text-white"
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
            >
              {centers.map((center) => (
                <option key={center.id} value={center.id} className="text-slate-900">{center.name}</option>
              ))}
            </select>
          </label>
        ) : null}
      </header>

      {/* Auto-pulled System-Verified Live Operational Evidence */}
      {!active ? (
        <section className="rounded-2xl border border-sky-200 bg-gradient-to-r from-sky-50 to-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-[#0f4b94]">
                System-Verified Live Operational Evidence
              </p>
              <p className="mt-0.5 text-xs text-slate-600">
                Automatically synced from your CDC&apos;s live system records and shown directly to CSWDO evaluators.
              </p>
            </div>
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800">
              {live.registration_number || 'Registered CDC'}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              ['Enrolled Children', live.enrolled_children ?? 0],
              ['Child Health Records', live.health_records_count ?? 0],
              ['Feeding Programs', live.feeding_programs_count ?? 0],
              ['Parent Seminars', live.parent_seminars_count ?? 0],
              ['Curriculum Plans', live.curriculum_plans_count ?? 0],
            ].map(([label, val]) => (
              <div key={label} className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs">
                <p className="text-[11px] font-bold text-slate-500">{label}</p>
                <p className="mt-1 text-xl font-black text-slate-900">{val}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {error ? <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-800">{error}</div> : null}
      {message ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">{message}</div> : null}

      {active ? (
        <>
          <Link onClick={leave} to={`/cdw/accreditation-requirements/${workspace.cdc.id}`} className="inline-flex items-center gap-1.5 text-sm font-black text-[#0f4b94] hover:underline">
            ← Back to All 6 Requirement Sections
          </Link>

          <form onSubmit={save} className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <fieldset disabled={saving || review} className="space-y-6">
              {active.fields.map((field) => {
                if (field.kind === 'checkbox_group') {
                  const selectedList = Array.isArray(values[field.key]) ? values[field.key] : [];
                  return (
                    <div key={field.key}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black text-slate-900">{field.label}</span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                          {selectedList.length} / {field.options.length} checked
                        </span>
                      </div>
                      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                        {field.options.map((opt) => {
                          const checked = selectedList.includes(opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              disabled={saving || review}
                              onClick={() => toggleCheckboxOption(field.key, opt)}
                              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-xs font-semibold transition sm:text-sm ${
                                checked
                                  ? 'border-[#0f4b94] bg-sky-50 text-[#0f4b94] shadow-xs'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <span>{opt}</span>
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-xs font-black ${
                                  checked ? 'bg-[#0f4b94] text-white' : 'border border-slate-300 bg-white'
                                }`}
                              >
                                {checked ? '✓' : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                }

                if (field.kind === 'select') {
                  return (
                    <label key={field.key} className="block">
                      <span className="text-sm font-black text-slate-900">{field.label}</span>
                      <select
                        className={inputStyle}
                        value={values[field.key] || ''}
                        onChange={(event) => {
                          setValues({ ...values, [field.key]: event.target.value });
                          setDirty(true);
                        }}
                      >
                        <option value="">Select an option…</option>
                        {(field.options || []).map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </label>
                  );
                }

                return (
                  <label key={field.key} className="block">
                    <span className="text-sm font-black text-slate-900">{field.label}</span>
                    <input
                      type={field.kind}
                      min={field.kind === 'number' ? (field.min ?? 0) : undefined}
                      max={field.kind === 'number' ? (field.max ?? 10000) : undefined}
                      placeholder={field.placeholder || ''}
                      maxLength={500}
                      className={inputStyle}
                      value={values[field.key] ?? ''}
                      onChange={(event) => {
                        setValues({ ...values, [field.key]: event.target.value });
                        setDirty(true);
                      }}
                    />
                  </label>
                );
              })}

              {/* Required Documentary Proof Upload Card */}
              <div className="rounded-2xl border-2 border-dashed border-[#0f4b94]/30 bg-sky-50/50 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-black text-[#0f4b94]">
                      {active.evidence_label || 'Required Documentary Proof (PDF / JPG / PNG)'}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      Upload an official PDF, JPG, or PNG file (up to 10 MB). CSWDO Staff and Admin will preview this exact file during Document Review.
                    </p>
                  </div>
                  {active.filename ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreview({
                          url: `/cdcs/${workspace.cdc.id}/pre-opening/${section}/`,
                          filename: active.filename,
                          title: active.title,
                        })}
                        className="rounded-xl bg-[#0f4b94] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0b3b76]"
                      >
                        Preview Saved File
                      </button>
                      <button
                        type="button"
                        onClick={() => download(section, active.filename)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700"
                      >
                        Download
                      </button>
                    </div>
                  ) : null}
                </div>

                {!review ? (
                  <input
                    key={active.updated_at || section}
                    className="mt-3 block w-full text-sm text-slate-700 file:mr-4 file:rounded-xl file:border-0 file:bg-[#0f4b94] file:px-4 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-[#0b3b76]"
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(event) => {
                      const chosen = event.target.files?.[0];
                      if (chosen?.size > 10 * 1024 * 1024) {
                        setError('Choose a file smaller than 10 MB.');
                        event.target.value = '';
                        return;
                      }
                      setFile(chosen || null);
                      setDirty(true);
                    }}
                  />
                ) : null}

                {file ? (
                  <div className="mt-2 space-y-2">
                    <p className="text-xs font-bold text-emerald-700">Ready to upload: {file.name}</p>
                    {file.type?.startsWith('image/') ? (
                      <img
                        src={URL.createObjectURL(file)}
                        alt="Selected evidence preview"
                        className="max-h-48 rounded-xl border border-slate-200 object-contain shadow-xs"
                      />
                    ) : null}
                  </div>
                ) : active.filename ? (
                  <p className="mt-2 text-xs font-semibold text-slate-600">Current saved file: 📄 {active.filename} (click Preview Saved File to view photo/PDF)</p>
                ) : (
                  <p className="mt-2 text-xs font-semibold text-amber-700">Required: Upload supporting photo evidence (.JPG/.PNG) or official PDF document to mark this section complete.</p>
                )}
              </div>
            </fieldset>

            {!review ? (
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
                <span className="text-xs font-semibold text-slate-500">
                  {dirty ? 'You have unsaved changes.' : 'All changes saved.'}
                </span>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#0f4b94] px-6 py-3 text-sm font-black text-white shadow-sm transition hover:bg-[#0b3b76] disabled:opacity-50"
                >
                  {saving ? 'Saving…' : 'Save Requirement Section'}
                </button>
              </div>
            ) : null}
          </form>
        </>
      ) : (
        <>
          <section aria-label="Accreditation documentary requirements" className="grid gap-4 md:grid-cols-2">
            {workspace.groups.map((group, index) => {
              const secData = workspace.sections.find((item) => item.key === group.key);
              return (
                <article key={group.key} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-[#0f4b94]/40">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0f4b94]/10 text-sm font-black text-[#0f4b94]">
                          {index + 1}
                        </span>
                        <div>
                          <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                            {group.eccd_ref || 'ECCD Requirement'}
                          </p>
                          <h2 className="text-base font-black text-slate-900">{group.title}</h2>
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${group.done ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                        {group.status}
                      </span>
                    </div>
                    <p className="mt-3 text-xs leading-5 text-slate-600">{group.description}</p>

                    {review && secData ? (
                      <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs">
                        {(secData.fields || []).map((field) => {
                          const val = secData.data?.[field.key];
                          return (
                            <div key={field.key}>
                              <p className="font-bold text-slate-500">{field.label}</p>
                              <p className="mt-0.5 font-semibold text-slate-900">
                                {Array.isArray(val) ? (val.length ? val.join(' · ') : 'None selected') : (val || 'Not provided')}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                    {secData?.filename ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPreview({
                            url: `/cdcs/${workspace.cdc.id}/pre-opening/${group.key}/`,
                            filename: secData.filename,
                            title: group.title,
                          })}
                          className="rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-bold text-[#0f4b94] hover:bg-sky-100"
                        >
                          Preview PDF/Photo
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] font-semibold text-amber-700">Document upload needed</span>
                    )}

                    {!review ? (
                      <Link
                        className="inline-flex items-center gap-1 rounded-xl bg-[#0f4b94] px-3.5 py-2 text-xs font-black text-white transition hover:bg-[#0b3b76]"
                        to={requirementLink(workspace.cdc.id, group.key)}
                      >
                        {group.done ? 'Review / Edit' : 'Complete Form'} →
                      </Link>
                    ) : secData?.filename ? (
                      <button
                        type="button"
                        onClick={() => download(group.key, secData.filename)}
                        className="text-xs font-bold text-[#0f4b94] underline"
                      >
                        Download
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </section>

          {!review ? (
            <aside className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-black text-slate-900">Ready for CSWDO Accreditation / Recognition Review?</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Once all 6 ECCD requirement sections and documentary uploads are complete, submit your Recognition request for CSWDO Staff evaluation.
                </p>
              </div>
              <Link
                to="/cdw/accreditation"
                className="shrink-0 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
              >
                Open Accreditation Page →
              </Link>
            </aside>
          ) : null}
        </>
      )}

      <FilePreviewModal
        open={Boolean(preview)}
        url={preview?.url}
        filename={preview?.filename}
        title={preview?.title}
        onClose={() => setPreview(null)}
      />
    </main>
  );
}
