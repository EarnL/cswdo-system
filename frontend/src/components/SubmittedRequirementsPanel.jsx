import React, { useEffect, useState } from 'react';
import api from '../api';
import FilePreviewModal from './FilePreviewModal';

export default function SubmittedRequirementsPanel({ cdcId, title = 'Submitted Accreditation Requirements & Documentary Proofs (MOVs)', defaultExpanded = false }) {
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!cdcId) return undefined;
    let alive = true;
    setLoading(true);
    setError('');
    api.get(`/cdcs/${cdcId}/pre-opening/`, { cache: false })
      .then((res) => {
        if (alive) setWorkspace(res.data);
      })
      .catch(() => {
        if (alive) setError('Unable to load submitted requirements for this CDC.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [cdcId]);

  const handleDownload = async (sectionKey, filename) => {
    try {
      const response = await api.get(`/cdcs/${cdcId}/pre-opening/${sectionKey}/`, { responseType: 'blob', cache: false });
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename || `${sectionKey}.pdf`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Unable to download the supporting file.');
    }
  };

  if (!cdcId) return null;

  const live = workspace?.live_evidence || {};
  const sections = workspace?.sections || [];
  const groupsByKey = Object.fromEntries((workspace?.groups || []).map((g) => [g.key, g]));

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((prev) => !prev);
          }
        }}
        className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-sky-50/50 ${expanded ? 'border-b border-slate-200 bg-slate-50/80' : 'bg-white'}`}
      >
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#0f4b94]">
            CDW Input · Document Review (MOV Packet)
          </p>
          <h3 className="mt-0.5 text-base font-black text-slate-900 sm:text-lg">{title}</h3>
          {!expanded ? (
            <p className="mt-0.5 text-xs text-slate-500">
              Collapsed to keep your checklist in view — click to inspect uploaded proofs &amp; live operational records.
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2.5">
          {workspace ? (
            <span
              className={`rounded-full px-3 py-1 text-xs font-black ${
                workspace.complete
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {workspace.completedCount} / {workspace.groups?.length || 6} Complete ({workspace.readiness}%)
            </span>
          ) : null}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((prev) => !prev);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-black transition ${
              expanded
                ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                : 'border-[#0f4b94] bg-[#0f4b94] text-white hover:bg-[#0b3b76]'
            }`}
          >
            <span>{expanded ? 'Hide MOV Packet' : 'Show MOV Packet'}</span>
            <span aria-hidden="true">{expanded ? '▲' : '▼'}</span>
          </button>
        </div>
      </div>

      {expanded ? (
        <div className="p-5">
          {loading ? (
            <p className="py-4 text-sm text-slate-500">Loading submitted requirements and files...</p>
          ) : error ? (
            <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</div>
          ) : (
            <div className="space-y-5">
              {/* Auto-pulled System-Verified Live Evidence */}
              <div className="rounded-xl border border-sky-200 bg-gradient-to-r from-sky-50 to-blue-50/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-black uppercase tracking-wide text-[#0f4b94]">
                    System-Verified Live Operational Records
                  </p>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700 shadow-sm">
                    Reg. No. {live.registration_number || 'Pending'}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  {[
                    ['Enrolled Children', live.enrolled_children ?? 0],
                    ['Health Records', live.health_records_count ?? 0],
                    ['Feeding Programs', live.feeding_programs_count ?? 0],
                    ['Parent Seminars', live.parent_seminars_count ?? 0],
                    ['Curriculum Plans', live.curriculum_plans_count ?? 0],
                  ].map(([label, count]) => (
                    <div key={label} className="rounded-lg border border-white/80 bg-white/90 px-3 py-2 shadow-xs">
                      <p className="text-[11px] font-semibold text-slate-500">{label}</p>
                      <p className="mt-0.5 text-lg font-black text-slate-900">{count}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* All 6 Structured Requirement Cards */}
              <div className="grid gap-4 md:grid-cols-2">
                {sections.map((section, idx) => {
                  const statusInfo = groupsByKey[section.key] || {};
                  const data = section.data || {};
                  const hasFile = Boolean(section.filename);

                  return (
                    <article
                      key={section.key}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-slate-300"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0f4b94]/10 text-xs font-black text-[#0f4b94]">
                              {idx + 1}
                            </span>
                            <div>
                              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                {section.eccd_ref || 'ECCD Requirement'}
                              </p>
                              <h4 className="text-sm font-black text-slate-900">{section.title}</h4>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                              statusInfo.done
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {statusInfo.status || 'Not started'}
                          </span>
                        </div>

                        <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
                          {(section.fields || []).map((field) => {
                            const val = data[field.key];
                            if (field.kind === 'checkbox_group') {
                              const checkedList = Array.isArray(val) ? val : [];
                              return (
                                <div key={field.key}>
                                  <p className="text-[11px] font-bold text-slate-500">{field.label}</p>
                                  {checkedList.length ? (
                                    <div className="mt-1 flex flex-wrap gap-1.5">
                                      {checkedList.map((item) => (
                                        <span
                                          key={item}
                                          className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200/70"
                                        >
                                          <span aria-hidden="true">✓</span> {item}
                                        </span>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="mt-0.5 text-xs italic text-slate-400">None selected</p>
                                  )}
                                </div>
                              );
                            }
                            return (
                              <div key={field.key} className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="font-semibold text-slate-500">{field.label}:</span>
                                <span className="text-right font-bold text-slate-900">
                                  {val !== undefined && val !== null && String(val).trim() !== '' ? String(val) : 'Not provided'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        {hasFile ? (
                          <>
                            <span className="max-w-[190px] truncate text-xs font-semibold text-slate-700" title={section.filename}>
                              📄 {section.filename}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreview({
                                  url: `/cdcs/${cdcId}/pre-opening/${section.key}/`,
                                  filename: section.filename,
                                  title: section.title,
                                })}
                                className="rounded-lg bg-[#0f4b94] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#0b3b76]"
                              >
                                Preview
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownload(section.key, section.filename)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                              >
                                Download
                              </button>
                            </div>
                          </>
                        ) : (
                          <span className="text-xs font-semibold text-rose-600">No document uploaded yet</span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : null}

      <FilePreviewModal
        open={Boolean(preview)}
        url={preview?.url}
        filename={preview?.filename}
        title={preview?.title}
        onClose={() => setPreview(null)}
      />
    </section>
  );
}
