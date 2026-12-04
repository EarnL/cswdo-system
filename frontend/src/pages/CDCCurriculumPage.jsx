import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../api';
import { toast } from '../components/ToastProvider';
import './CDCCurriculumPage.css';

const normalizeList = (payload) => Array.isArray(payload) ? payload : Array.isArray(payload?.results) ? payload.results : [];

const COMPLETE_LRP = {
  id: 'complete',
  number: 'ALL',
  title: 'Complete Pre-K LRP Compendium',
  tag: 'All 8 Volumes · Official PDF',
  filename: 'LRPs.pdf',
  url: '/curriculum/LRPs.pdf',
};

const LRP_BOOKS = [
  { id: 'lrp-1', number: '01', title: 'LRP No. 1', meta: '28 pages', cover: 'lrp-cover-1', filename: 'LRP-1-28-pages-in-all.pdf', url: '/curriculum/LRP-1-28-pages-in-all.pdf' },
  { id: 'lrp-2', number: '02', title: 'LRP No. 2', meta: '35 pages', cover: 'lrp-cover-2', filename: 'LRP-2-35-pages-in-all.pdf', url: '/curriculum/LRP-2-35-pages-in-all.pdf' },
  { id: 'lrp-3', number: '03', title: 'LRP No. 3', meta: '134 pages', cover: 'lrp-cover-3', filename: 'LRP-3-134-pages-in-all.pdf', url: '/curriculum/LRP-3-134-pages-in-all.pdf' },
  { id: 'lrp-4', number: '04', title: 'LRP No. 4', meta: '18 pages', cover: 'lrp-cover-4', filename: 'LRP-4-18-pages-in-all.pdf', url: '/curriculum/LRP-4-18-pages-in-all.pdf' },
  { id: 'lrp-5', number: '05', title: 'LRP No. 5', meta: 'Q1 · 267 pages', cover: 'lrp-cover-5', filename: 'LRP-5-Q1-267-pages-in-all.pdf', url: '/curriculum/LRP-5-Q1-267-pages-in-all.pdf' },
  { id: 'lrp-6', number: '06', title: 'LRP No. 6', meta: 'Q2 · 285 pages', cover: 'lrp-cover-6', filename: 'LRP-6-Q2-285-pages-in-all.pdf', url: '/curriculum/LRP-6-Q2-285-pages-in-all.pdf' },
  { id: 'lrp-7', number: '07', title: 'LRP No. 7', meta: '123 pages', cover: 'lrp-cover-7', filename: 'LRP-7-123-pages-in-all.pdf', url: '/curriculum/LRP-7-123-pages-in-all.pdf' },
  { id: 'lrp-8', number: '08', title: 'LRP No. 8', meta: '221 pages', cover: 'lrp-cover-8', filename: 'LRP-8-221-pages-in-all.pdf', url: '/curriculum/LRP-8-221-pages-in-all.pdf' },
];

const SHELF_ROWS = [LRP_BOOKS.slice(0, 4), LRP_BOOKS.slice(4, 8)];

function Badge({ children, tone = 'slate' }) {
  const tones = {
    slate: 'border-slate-200 bg-slate-50 text-slate-700',
    blue: 'border-blue-200 bg-blue-50 text-blue-700',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    amber: 'border-amber-200 bg-amber-50 text-amber-700',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones[tone] || tones.slate}`}>
      {children}
    </span>
  );
}

function BookOpenIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2Z" />
      <path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7Z" />
    </svg>
  );
}

function ExternalIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

function DownloadIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  );
}

function LrpBookshelf({ selectedFile, onSelect }) {
  return (
    <section className="lrp-shelf-unit" aria-label="Learning Resource Packages Bookshelf">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="lgu-kicker">LRP Bookshelf</p>
          <h2 className="mt-1 text-lg font-bold text-slate-900">Learning Resource Packages</h2>
        </div>
        <Badge tone="blue">9 Official PDFs</Badge>
      </div>

      {/* Featured complete volume */}
      <div className="mb-7">
        <button
          type="button"
          onClick={() => onSelect(COMPLETE_LRP)}
          aria-pressed={selectedFile.id === COMPLETE_LRP.id}
          className={`lrp-featured-book ${selectedFile.id === COMPLETE_LRP.id ? 'is-active' : ''}`}
        >
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 text-brand-gold">
              <BookOpenIcon className="h-6 w-6" />
            </span>
            <div>
              <span className="inline-block text-[11px] font-semibold uppercase tracking-widest text-amber-300">
                Complete Edition
              </span>
              <span className="mt-0.5 block text-lg font-bold leading-snug text-white">
                {COMPLETE_LRP.title}
              </span>
              <span className="mt-0.5 block text-xs text-sky-100/85">{COMPLETE_LRP.tag}</span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3.5 py-2 text-xs font-semibold text-white">
            {selectedFile.id === COMPLETE_LRP.id ? 'Reading Now' : 'Read Full Set'}
          </span>
        </button>
      </div>

      {/* Two clean shelf rows of 4 books each */}
      {SHELF_ROWS.map((row, rowIndex) => (
        <div key={rowIndex} className="lrp-shelf-row">
          <div className="lrp-shelf-books">
            {row.map((book) => {
              const active = selectedFile.id === book.id;
              return (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => onSelect(book)}
                  aria-pressed={active}
                  className={`lrp-book ${book.cover} ${active ? 'is-active' : ''}`}
                >
                  {active ? <span className="lrp-book-ribbon" aria-hidden="true" /> : null}
                  <div className="flex items-start justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-white/75">
                      Pre-K
                    </span>
                    <span className="lrp-book-num">{book.number}</span>
                  </div>
                  <div className="lrp-book-meta">
                    <span className="lrp-book-title">{book.title}</span>
                    <span className="lrp-book-pages">{book.meta}</span>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="lrp-shelf-ledge" aria-hidden="true" />
        </div>
      ))}
    </section>
  );
}

function DocumentReader({ file, readerRef }) {
  return (
    <section
      ref={readerRef}
      aria-label="Document reader"
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand-navy">
            <BookOpenIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-slate-900">{file.title}</h3>
            <p className="truncate text-xs text-slate-500">{file.meta || file.tag}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={file.url}
            download={file.filename}
            className="lgu-button-secondary gap-1.5 px-3.5 py-2 text-xs"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            Download
          </a>
          <a
            href={file.url}
            target="_blank"
            rel="noopener noreferrer"
            className="lgu-button-primary gap-1.5 px-3.5 py-2 text-xs"
          >
            <ExternalIcon className="h-3.5 w-3.5" />
            Open PDF
          </a>
        </div>
      </div>
      <iframe title={file.title} src={file.url} className="h-[74vh] min-h-[580px] w-full bg-slate-100" />
    </section>
  );
}

function CdcRow({ cdc, distribution, selected, onToggle }) {
  return (
    <label className={`grid cursor-pointer gap-3 border-b border-slate-200 px-4 py-3.5 last:border-b-0 lg:grid-cols-[28px_1fr_140px_110px] lg:items-center ${distribution ? 'bg-slate-50/70' : 'bg-white hover:bg-blue-50/40'}`}>
      <input
        type="checkbox"
        checked={selected}
        disabled={Boolean(distribution)}
        onChange={() => onToggle(cdc.id)}
        className="h-4 w-4 rounded border-slate-300"
      />
      <span className="min-w-0">
        <span className="block truncate font-semibold text-slate-900">{cdc.name}</span>
        <span className="block truncate text-xs text-slate-500">
          {cdc.barangay_name || 'No barangay'} · {cdc.assigned_cdw_name || 'Unassigned'}
        </span>
      </span>
      <span className="truncate text-xs font-medium text-slate-600">{cdc.license_number || 'Grant active'}</span>
      {distribution ? <Badge tone="green">Sent</Badge> : <Badge tone="amber">Pending</Badge>}
    </label>
  );
}

function CDCCurriculumPage() {
  const role = localStorage.getItem('role') || '';
  const isStaff = role === 'staff';
  const isAdmin = role === 'admin';
  const isCdw = role === 'cdw';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [cdcs, setCdcs] = useState([]);
  const [distributions, setDistributions] = useState([]);
  const [selectedCdcIds, setSelectedCdcIds] = useState([]);
  const [selectedFile, setSelectedFile] = useState(COMPLETE_LRP);
  const [activeTab, setActiveTab] = useState('bookshelf');
  const readerRef = useRef(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const cdcQuery = isCdw ? '?assigned_to_me=true' : '';
      const [cdcRes, distributionRes] = await Promise.all([
        api.get(`/cdcs/${cdcQuery}`),
        api.get('/curriculum-distributions/'),
      ]);
      setCdcs(normalizeList(cdcRes.data));
      setDistributions(normalizeList(distributionRes.data));
    } catch (err) {
      console.error(err);
      setError('Unable to load Curriculum Guide / LRP records.');
    } finally {
      setLoading(false);
    }
  }, [isCdw]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const distributionByCdc = useMemo(() => {
    const map = new Map();
    distributions.forEach((item) => map.set(String(item.cdc), item));
    return map;
  }, [distributions]);

  const grantCdcs = useMemo(() => cdcs.filter((cdc) => cdc.has_valid_grant_to_operate), [cdcs]);
  const pendingCdcs = useMemo(() => grantCdcs.filter((cdc) => !distributionByCdc.has(String(cdc.id))), [grantCdcs, distributionByCdc]);
  const distributedCdcs = useMemo(() => grantCdcs.filter((cdc) => distributionByCdc.has(String(cdc.id))), [grantCdcs, distributionByCdc]);
  const myDistribution = isCdw ? distributions[0] : null;
  const hasCdwGrant = isCdw && grantCdcs.length > 0;
  const canViewFiles = isStaff || isAdmin || Boolean(myDistribution);

  const handleSelectBook = (file) => {
    setSelectedFile(file);
    if (readerRef.current && window.innerWidth < 1024) {
      readerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const toggleCdc = (cdcId) => {
    setSelectedCdcIds((current) => (
      current.includes(cdcId) ? current.filter((id) => id !== cdcId) : [...current, cdcId]
    ));
  };

  const selectAllPending = () => {
    setSelectedCdcIds(pendingCdcs.map((cdc) => cdc.id));
  };

  const sendSelected = async () => {
    if (!selectedCdcIds.length) {
      toast.warning('Select at least one accredited CDC.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await api.post('/curriculum-distributions/bulk-send/', { cdc_ids: selectedCdcIds });
      const createdCount = response.data?.created_count || 0;
      setSelectedCdcIds([]);
      toast.success(`LRPs sent to ${createdCount} CDC(s).`);
      await loadData();
    } catch (err) {
      console.error(err);
      const msg = err.response?.data?.error || 'Failed to send LRPs.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (!['cdw', 'staff', 'admin'].includes(role)) {
    return <section className="lgu-alert-warning">Curriculum is not available for this role.</section>;
  }

  return (
    <div className="lrp-library mx-auto max-w-7xl">
      {/* Compact, clean header */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <p className="lgu-kicker">Curriculum Library</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {isStaff ? 'Curriculum & LRP Distribution' : isAdmin ? 'Curriculum Monitoring' : 'Curriculum Implementation'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isCdw ? (
            hasCdwGrant && myDistribution ? (
              <Badge tone="green">LRPs Provided</Badge>
            ) : hasCdwGrant ? (
              <Badge tone="amber">Awaiting CSWDO Distribution</Badge>
            ) : (
              <Badge tone="slate">Requires Grant to Operate</Badge>
            )
          ) : (
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('bookshelf')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${activeTab === 'bookshelf' ? 'bg-brand-navy text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                LRP Bookshelf
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('distribution')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${activeTab === 'distribution' ? 'bg-brand-navy text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {isStaff ? 'Send to CDCs' : 'CDC Status'}
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${activeTab === 'distribution' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
                  {isStaff ? pendingCdcs.length : distributedCdcs.length}
                </span>
              </button>
            </div>
          )}
        </div>
      </section>

      {error ? <section className="lgu-alert-error" role="alert">{error}</section> : null}
      {loading ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Loading library…
        </section>
      ) : null}

      {/* CDW waiting notices (concise) */}
      {!loading && isCdw && !canViewFiles ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm font-medium text-amber-900">
          {hasCdwGrant
            ? 'Your CDC has an active Grant to Operate. LRP volumes will appear on your bookshelf once sent by CSWDO Staff.'
            : 'LRP volumes unlock once your CDC receives an active Grant to Operate.'}
        </section>
      ) : null}

      {/* Staff Distribution Tab */}
      {!loading && isStaff && activeTab === 'distribution' ? (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Accredited CDCs</h2>
              <p className="text-xs text-slate-500">{distributedCdcs.length} sent · {pendingCdcs.length} pending</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={selectAllPending} className="lgu-button-secondary px-3.5 py-2 text-xs">
                Select Pending
              </button>
              <button type="button" disabled={saving || !selectedCdcIds.length} onClick={sendSelected} className="lgu-button-primary px-3.5 py-2 text-xs">
                {saving ? 'Sending…' : `Send LRPs (${selectedCdcIds.length})`}
              </button>
            </div>
          </div>
          <div>
            {grantCdcs.map((cdc) => (
              <CdcRow
                key={cdc.id}
                cdc={cdc}
                distribution={distributionByCdc.get(String(cdc.id))}
                selected={selectedCdcIds.includes(cdc.id)}
                onToggle={toggleCdc}
              />
            ))}
            {!grantCdcs.length ? <div className="p-8 text-center text-sm text-slate-500">No CDC currently has an active Grant to Operate.</div> : null}
          </div>
        </section>
      ) : null}

      {/* Admin Distribution Tab */}
      {!loading && isAdmin && activeTab === 'distribution' ? (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">CDCs With LRPs</h2>
              <p className="text-xs text-slate-500">{distributedCdcs.length} of {grantCdcs.length} accredited CDCs</p>
            </div>
            <Badge tone="green">{distributedCdcs.length} Provided</Badge>
          </div>
          <div>
            {distributedCdcs.map((cdc) => {
              const distribution = distributionByCdc.get(String(cdc.id));
              return (
                <div key={cdc.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 last:border-b-0">
                  <div>
                    <p className="font-semibold text-slate-900">{cdc.name}</p>
                    <p className="text-xs text-slate-500">
                      {cdc.barangay_name || 'No barangay'} · {cdc.assigned_cdw_name || 'Unassigned'} · Sent {distribution?.sent_at ? new Date(distribution.sent_at).toLocaleDateString() : '—'}
                    </p>
                  </div>
                  <Badge tone="green">Provided</Badge>
                </div>
              );
            })}
            {!distributedCdcs.length ? <div className="p-8 text-center text-sm text-slate-500">No CDC has received LRPs yet.</div> : null}
          </div>
        </section>
      ) : null}

      {/* Main Bookshelf + Built-in PDF Reader */}
      {!loading && canViewFiles && (isCdw || activeTab === 'bookshelf') ? (
        <>
          <LrpBookshelf selectedFile={selectedFile} onSelect={handleSelectBook} />
          <DocumentReader file={selectedFile} readerRef={readerRef} />
        </>
      ) : null}
    </div>
  );
}

export default CDCCurriculumPage;
