import React, { useEffect, useState } from 'react';
import api from '../api';
import SubmittedRequirementsPanel from '../components/SubmittedRequirementsPanel';
import Table2EvaluationSummary from '../components/Table2EvaluationSummary';

export default function BarangayCentersPage() {
  const [cdcs, setCdcs] = useState([]);
  const [requests, setRequests] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const barangayName = localStorage.getItem('selected_barangay_name') || 'Assigned Barangay';

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      api.get('/cdcs/', { cache: false }),
      api.get('/accreditation-requests/', { cache: false }),
    ])
      .then(([cdcRes, reqRes]) => {
        if (!alive) return;
        const cdcList = Array.isArray(cdcRes.data) ? cdcRes.data : cdcRes.data?.results || [];
        const reqList = Array.isArray(reqRes.data) ? reqRes.data : reqRes.data?.results || [];
        setCdcs(cdcList);
        setRequests(reqList);
        if (cdcList.length) setSelectedId(cdcList[0].id);
      })
      .catch(() => {
        if (alive) setError('Unable to load barangay CDCs.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, []);

  const selectedCdc = cdcs.find((c) => c.id === selectedId) || cdcs[0] || null;
  const cdcRequests = selectedCdc ? requests.filter((r) => r.cdc === selectedCdc.id) : [];
  const latestRequest = cdcRequests[0] || null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0f4b94]">
          Barangay {barangayName} · Monitoring &amp; Recognition Results
        </p>
        <h1 className="mt-1 text-2xl font-black text-slate-950">Barangay Child Development Centers</h1>
        <p className="mt-1 text-sm text-slate-600">
          Inspect your barangay&apos;s registered centers, verify submitted accreditation requirements, and view full ECCD Table 2 evaluation scores.
        </p>

        {cdcs.length > 1 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {cdcs.map((cdc) => (
              <button
                key={cdc.id}
                type="button"
                onClick={() => setSelectedId(cdc.id)}
                className={`rounded-xl px-4 py-2 text-xs font-black transition ${
                  selectedCdc?.id === cdc.id
                    ? 'bg-[#0f4b94] text-white shadow-sm'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {cdc.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {error ? <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">{error}</div> : null}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading center records...</div>
      ) : !selectedCdc ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No registered Child Development Centers found for this barangay yet.
        </div>
      ) : (
        <div className="space-y-6">
          <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs font-bold text-slate-400">Center Name</p>
              <p className="mt-1 text-base font-black text-slate-950">{selectedCdc.name}</p>
              <p className="text-xs text-slate-500">{selectedCdc.address || `Barangay ${selectedCdc.barangay_name}`}</p>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-400">Registration Status</p>
              <p className="mt-1 text-sm font-black text-emerald-700">
                {selectedCdc.registration_number || 'Registered (Operating)'}
              </p>
              <p className="text-xs text-slate-500">Type: {selectedCdc.cdc_type === 'private' ? 'Private CDC/LC' : 'Public CDC'}</p>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-400">Assigned CDW</p>
              <p className="mt-1 text-sm font-black text-slate-900">{selectedCdc.assigned_cdw_name || 'Not yet assigned'}</p>
              <p className="text-xs text-slate-500">Enrolled: {selectedCdc.current_enrollment || 0} / {selectedCdc.effective_capacity || selectedCdc.max_capacity}</p>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-400">Recognition Status</p>
              <p className="mt-1 text-sm font-black text-[#0f4b94]">
                {selectedCdc.recognition_level || selectedCdc.accreditation_status?.replaceAll('_', ' ') || 'Pending'}
              </p>
              <p className="text-xs text-slate-500">
                {selectedCdc.license_expiry_date ? `Valid until ${selectedCdc.license_expiry_date}` : 'Not yet conferred'}
              </p>
            </div>
          </section>

          {latestRequest ? (
            <Table2EvaluationSummary request={latestRequest} />
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
              No Recognition / Accreditation evaluation has been submitted yet for this CDC.
            </div>
          )}

          <SubmittedRequirementsPanel
            cdcId={selectedCdc.id}
            title={`Submitted Documentary Requirements (MOVs) — ${selectedCdc.name}`}
          />
        </div>
      )}
    </div>
  );
}
