import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  Legend,
  LinearScale,
  Title,
  Tooltip,
} from 'chart.js';
import api from '../api';
import PopulationAdoptionStatus from '../components/PopulationAdoptionStatus';
import ChartInsightModal from '../components/ChartInsightModal';
import { LoadingSpinner, LoadingState } from '../components/LoadingState';
import { getExtremes, simpleFinding, sliceInsight } from '../utils/chartInsights';
import { escapeHtml } from '../utils/htmlEscape';
import { toast } from '../components/ToastProvider';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Title, Tooltip, Legend);

const formatNumber = (value) => Number(value || 0).toLocaleString();
const formatPercent = (value) => `${Number(value || 0).toFixed(1)}%`;
const POPULATION_ACTION_TIMEOUT_MS = 5 * 60 * 1000;

const ageLabels = {
  early_childhood_0_2: 'Ages 0–2',
  daycare_3_4: 'Daycare (Ages 3–4)',
  kindergarten_5: 'Age 5 (Kindergarten)',
  early_school_6_9: 'Ages 6–9',
  pre_teen_10_12: 'Ages 10–12',
  adolescents_13_17: 'Ages 13–17',
  young_adults_18_24: 'Ages 18–24',
  adults_25_59: 'Ages 25–59',
  seniors_60_plus: 'Ages 60+',
};

const statusBadgeMeta = (status) => {
  const map = {
    current_basis: { label: 'Current Basis', cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' },
    sent_to_cswdo: { label: 'Pending Approval', cls: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' },
    archived: { label: 'Archived', cls: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200' },
    rejected_by_admin: { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200' },
    received_by_cswdo: { label: 'Received', cls: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200' },
  };
  return map[status] || { label: (status || 'Unknown').replaceAll('_', ' '), cls: 'bg-slate-100 text-slate-600' };
};

const priorityBadgeClass = (priority) => {
  if (priority === 'high') return 'bg-rose-50 text-rose-700 ring-1 ring-rose-200';
  if (priority === 'medium') return 'bg-amber-50 text-amber-800 ring-1 ring-amber-200';
  return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200';
};

const normalizeBarangayRow = (value) => {
  if (typeof value === 'number') {
    return {
      count: value,
      children_total: value,
      under_five_total: value,
      school_age_total: 0,
      adolescent_total: 0,
      planning_priority: value >= 25 ? 'high' : value >= 15 ? 'medium' : 'standard',
    };
  }
  return value || {};
};

const normalizeAgeRow = (value, totalPop) => {
  if (typeof value === 'number') {
    const pct = totalPop ? (value / totalPop) * 100 : 0;
    return { count: value, percentage: pct };
  }
  return value || { count: 0, percentage: 0 };
};

function StatCard({ label, value, accent = 'blue', hint }) {
  const accents = {
    blue: 'border-l-[#0f4b94] text-[#0f4b94]',
    green: 'border-l-emerald-600 text-emerald-700',
    amber: 'border-l-amber-500 text-amber-700',
    slate: 'border-l-slate-400 text-slate-800',
  };

  return (
    <div className={`lgu-card rounded-xl border border-slate-200 border-l-4 bg-white px-4 py-4 shadow-sm ${accents[accent]}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1.5 text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function LatestHistoryLine({ item }) {
  const latest = item?.history?.[0];
  if (!latest) return null;
  return (
    <p className="mt-2 text-xs text-slate-500">
      <span className="font-semibold text-slate-700">Audit:</span> {latest.message}
      {latest.remarks ? ` · "${latest.remarks}"` : ''}
    </p>
  );
}

function PopulationDataPage() {
  const location = useLocation();
  const userRole = localStorage.getItem('role') || '';
  const isAdmin = userRole === 'admin';
  const [receivedData, setReceivedData] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);
  const [selectedAcademicYear, setSelectedAcademicYear] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionState, setActionState] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [selectedAnalysis, setSelectedAnalysis] = useState(null);
  const [modalTab, setModalTab] = useState('overview');
  const [activeChartInsight, setActiveChartInsight] = useState(null);
  const [barangaySearch, setBarangaySearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [historyLimit, setHistoryLimit] = useState(8);

  const notificationFocus = useMemo(() => new URLSearchParams(location.search).get('notification_focus') || '', [location.search]);
  const isPendingPopulationFocus = notificationFocus === 'cswdo_population_waiting';
  const isActionProcessing = Boolean(actionState);
  const actionKey = actionState?.key || '';

  useEffect(() => {
    if (!actionKey) return undefined;
    const timer = window.setTimeout(() => {
      setActionState((current) => (
        current ? { ...current, message: 'Still updating population data. Please wait...' } : current
      ));
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [actionKey]);

  const fetchPopulationData = useCallback(async () => {
    try {
      setLoading(true);
      const [populationResponse, academicYearResponse] = await Promise.all([
        api.get('/population-data/'),
        api.get('/academic-years/'),
      ]);
      const years = academicYearResponse.data || [];
      const visibleStatuses = isAdmin
        ? ['sent_to_cswdo', 'received_by_cswdo', 'current_basis', 'archived', 'rejected_by_admin']
        : ['received_by_cswdo', 'current_basis', 'archived'];
      const cswdoData = (populationResponse.data || []).filter((item) => visibleStatuses.includes(item.status));
      const activeYear = years.find((item) => item.is_active) || years[0];
      setAcademicYears(years);
      setReceivedData(cswdoData);
      setSelectedAcademicYear((current) => current || String(activeYear?.id || cswdoData[0]?.academic_year || ''));
      setError('');
    } catch (err) {
      console.error('Failed to fetch population data:', err);
      setError('Failed to load population data.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    fetchPopulationData();
  }, [fetchPopulationData]);

  const openAnalytics = (dataset, initialTab = 'overview') => {
    setBarangaySearch('');
    setPriorityFilter('all');
    setModalTab(initialTab);
    setSelectedAnalysis(dataset);
  };

  const handleMarkReceived = async (dataId) => {
    if (!isAdmin || isActionProcessing) return;
    setFeedback(null);
    setActionState({
      key: `${dataId}-receive`,
      title: 'Applying new population basis',
      message: 'Updating population-dependent records and displays...',
    });
    try {
      await api.post(
        `/population-data/${dataId}/mark_received_by_cswdo/`,
        null,
        { timeout: POPULATION_ACTION_TIMEOUT_MS }
      );
      await fetchPopulationData();
      setFeedback({
        type: 'success',
        title: 'New population basis applied successfully.',
        message: 'City planning figures are updated. CDWs can review and apply the update from their dashboards. Child records are retained.',
      });
    } catch (err) {
      console.error('Failed to mark as received:', err);
      setFeedback({
        type: 'error',
        title: 'Failed to apply the new population basis.',
        message: err?.response?.data?.error || err?.response?.data?.detail || 'Please try again.',
      });
    } finally {
      setActionState(null);
    }
  };

  const handleArchivePopulationBasis = async (dataId) => {
    if (!isAdmin || isActionProcessing) return;
    const confirmed = window.confirm('Mark this population data as outdated and move it to history? Current planning data will be rebuilt from the latest available basis, or cleared if no replacement exists.');
    if (!confirmed) return;

    setFeedback(null);
    setActionState({
      key: `${dataId}-archive`,
      title: 'Archiving population basis',
      message: 'Moving dataset to history and refreshing planning figures...',
    });
    try {
      await api.post(
        `/population-data/${dataId}/archive_population_basis/`,
        null,
        { timeout: POPULATION_ACTION_TIMEOUT_MS }
      );
      setSelectedAnalysis(null);
      await fetchPopulationData();
      setFeedback({
        type: 'success',
        title: 'Population basis archived.',
        message: 'The outdated basis was moved to history and all population-dependent displays were refreshed.',
      });
    } catch (err) {
      console.error('Failed to archive population basis:', err);
      setFeedback({
        type: 'error',
        title: 'Failed to archive the population basis.',
        message: err?.response?.data?.error || err?.response?.data?.detail || 'Please try again.',
      });
    } finally {
      setActionState(null);
    }
  };

  const handleRejectPopulationData = async (dataId) => {
    if (!isAdmin || isActionProcessing) return;
    const remarks = window.prompt('Add rejection remarks for the history log, or leave blank.');
    if (remarks === null) return;

    setFeedback(null);
    setActionState({
      key: `${dataId}-reject`,
      title: 'Rejecting population data',
      message: 'Recording Admin decision. Please wait...',
    });
    try {
      await api.post(
        `/population-data/${dataId}/reject_population_data/`,
        { remarks },
        { timeout: POPULATION_ACTION_TIMEOUT_MS }
      );
      await fetchPopulationData();
      setFeedback({
        type: 'success',
        title: 'Population data rejected.',
        message: 'The forwarded file was moved to history and returned for CHO revision.',
      });
    } catch (err) {
      console.error('Failed to reject population data:', err);
      setFeedback({
        type: 'error',
        title: 'Failed to reject population data.',
        message: err?.response?.data?.error || err?.response?.data?.detail || 'Please try again.',
      });
    } finally {
      setActionState(null);
    }
  };

  const handleDownload = (data) => {
    if (isActionProcessing) return;
    if (!data?.data_file) {
      toast.warning('No uploaded file is available for download.');
      return;
    }
    window.open(data.data_file, '_blank', 'noopener,noreferrer');
  };

  const scopedReceivedData = useMemo(() => {
    if (!selectedAcademicYear) return receivedData;
    return receivedData.filter((item) => String(item.academic_year) === String(selectedAcademicYear));
  }, [receivedData, selectedAcademicYear]);

  const selectedAcademicYearRecord = academicYears.find((year) => String(year.id) === String(selectedAcademicYear));
  const isViewingActiveYear = Boolean(selectedAcademicYearRecord?.is_active);

  const activeBasisList = useMemo(() => {
    const current = scopedReceivedData.filter((item) => item.status === 'current_basis');
    if (current.length > 0 || isViewingActiveYear) return current;
    return scopedReceivedData.filter((item) => item.status === 'archived').slice(0, 1);
  }, [scopedReceivedData, isViewingActiveYear]);

  const pendingData = useMemo(
    () => (isAdmin ? scopedReceivedData.filter((item) => item.status === 'sent_to_cswdo') : []),
    [isAdmin, scopedReceivedData]
  );

  const historyData = useMemo(
    () =>
      receivedData.filter((item) => {
        if (['archived', 'received_by_cswdo', 'rejected_by_admin'].includes(item.status)) return true;
        return selectedAcademicYear && String(item.academic_year) !== String(selectedAcademicYear) && item.status !== 'sent_to_cswdo';
      }),
    [receivedData, selectedAcademicYear]
  );

  const totals = useMemo(() => {
    return activeBasisList.reduce(
      (acc, item) => {
        acc.population += item.total_population || 0;
        acc.records += item.total_records || 0;
        return acc;
      },
      { population: 0, records: 0 }
    );
  }, [activeBasisList]);

  const analysis = selectedAnalysis?.analysis_results || {};
  const executiveSummary = analysis.executive_summary || {};
  const totalPopForModal = executiveSummary.total_population || selectedAnalysis?.total_population || 0;

  const barangayRows = useMemo(() => {
    const raw = analysis.geographic_analysis?.barangay_breakdown || selectedAnalysis?.barangay_breakdown || {};
    return Object.entries(raw)
      .map(([name, val]) => [name, normalizeBarangayRow(val)])
      .sort((a, b) => (b[1].under_five_total || b[1].count || 0) - (a[1].under_five_total || a[1].count || 0));
  }, [analysis.geographic_analysis?.barangay_breakdown, selectedAnalysis?.barangay_breakdown]);

  const ageRows = useMemo(() => {
    const raw = analysis.age_distribution || selectedAnalysis?.age_distribution || {};
    return Object.entries(raw)
      .filter(([key]) => !key.includes('0_1'))
      .map(([key, val]) => [key, normalizeAgeRow(val, totalPopForModal)])
      .filter(([, val]) => (val.count || 0) > 0);
  }, [analysis.age_distribution, selectedAnalysis?.age_distribution, totalPopForModal]);

  const filteredBarangayRows = useMemo(() => {
    const q = barangaySearch.trim().toLowerCase();
    return barangayRows.filter(([barangay, data]) => {
      const matchesSearch = !q || barangay.toLowerCase().includes(q);
      const matchesPriority = priorityFilter === 'all' || (data.planning_priority || 'standard') === priorityFilter;
      return matchesSearch && matchesPriority;
    });
  }, [barangayRows, barangaySearch, priorityFilter]);

  const topChartBarangays = useMemo(() => barangayRows.slice(0, 8), [barangayRows]);
  const topUnderFiveBarangays = useMemo(
    () => [...barangayRows].sort((a, b) => (b[1].under_five_total || 0) - (a[1].under_five_total || 0)).slice(0, 5),
    [barangayRows]
  );

  const modalChildTotal = executiveSummary.child_population ?? barangayRows.reduce((s, [, d]) => s + (d.children_total || 0), 0);
  const modalUnderFiveTotal = executiveSummary.under_five_population ?? barangayRows.reduce((s, [, d]) => s + (d.under_five_total || 0), 0);

  const barangayChildrenChartData = useMemo(() => ({
    labels: topChartBarangays.map(([barangay]) => barangay),
    datasets: [
      {
        label: 'Children 0–17',
        data: topChartBarangays.map(([, data]) => data.children_total || 0),
        backgroundColor: '#0f4b94',
        borderRadius: 6,
      },
      {
        label: 'Under 5',
        data: topChartBarangays.map(([, data]) => data.under_five_total || 0),
        backgroundColor: '#f59e0b',
        borderRadius: 6,
      },
    ],
  }), [topChartBarangays]);

  const ageChartData = useMemo(() => ({
    labels: ageRows.map(([key]) => ageLabels[key] || `Age ${key}`),
    datasets: [
      {
        data: ageRows.map(([, data]) => data.count || 0),
        backgroundColor: ['#0f4b94', '#0284c7', '#14b8a6', '#f59e0b', '#6366f1', '#ec4899', '#64748b'],
        borderColor: '#ffffff',
        borderWidth: 2,
      },
    ],
  }), [ageRows]);

  const barChartOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    onClick: (_event, elements) => {
      const element = elements?.[0];
      if (!element) return;
      const [barangay, data] = topChartBarangays[element.index] || [];
      setActiveChartInsight({
        title: 'Children by Barangay',
        selectedLabel: barangay,
        selectedValue: `${formatNumber(data?.children_total || 0)} children 0–17`,
        meaning: 'Shows where children are concentrated by barangay so CSWDO can prioritize daycare slots and outreach.',
        itemInsight: `${barangay} has ${formatNumber(data?.children_total || 0)} children ages 0–17 and ${formatNumber(data?.under_five_total || 0)} under five.`,
        findings: simpleFinding({
          ...getExtremes(topChartBarangays.map(([name, row]) => ({ name, ...row })), (row) => row.children_total),
          labelGetter: (row) => row.name,
          unit: ' children ages 0–17',
        }),
        methodology: 'Plots children ages 0–17 and under-five counts from the analyzed barangay breakdown.',
        period: selectedAnalysis?.title || 'Selected population submission',
        factors: ['Barangay-level child population', 'Under-five population', 'Uploaded population dataset'],
        actions: ['Compare high under-five barangays with Service Coverage Gaps.', 'Switch to the Barangay Breakdown tab for exact figures.'],
      });
    },
    onHover: (event) => {
      if (event?.native?.target) event.native.target.style.cursor = 'pointer';
    },
    plugins: { legend: { position: 'top' } },
    scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
  }), [selectedAnalysis?.title, topChartBarangays]);

  const doughnutOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    cutout: '64%',
    onClick: (_event, elements) => {
      const element = elements?.[0];
      if (!element) return;
      const [key, data] = ageRows[element.index] || [];
      const label = ageLabels[key] || `Age ${key}`;
      const total = ageRows.reduce((sum, [, row]) => sum + Number(row?.count || 0), 0);
      const insight = sliceInsight(label, Number(data?.count || 0), total, 'people');
      setActiveChartInsight({
        title: 'Population Age Profile',
        selectedLabel: label,
        selectedValue: `${formatNumber(data?.count || 0)} people`,
        meaning: 'Shows the age distribution of the validated population submission.',
        itemInsight: `${insight.detail}`,
        findings: simpleFinding({
          ...getExtremes(ageRows.map(([ageKey, row]) => ({ name: ageLabels[ageKey] || `Age ${ageKey}`, count: Number(row?.count || 0) })), (row) => row.count),
          labelGetter: (row) => row.name,
          unit: ' people',
        }),
        methodology: 'Groups uploaded population records into age brackets.',
        period: selectedAnalysis?.title || 'Selected population submission',
        factors: ['Age distribution in validated CHO dataset'],
        actions: ['Focus CDC capacity planning on Daycare (Ages 3–4) and Early Childhood (Ages 0–2) brackets.'],
      });
    },
    onHover: (event) => {
      if (event?.native?.target) event.native.target.style.cursor = 'pointer';
    },
    plugins: { legend: { position: 'bottom' } },
  }), [ageRows, selectedAnalysis?.title]);

  const handleExportBarangayCsv = () => {
    if (!selectedAnalysis) return;
    const headers = ['Barangay', 'Total Population', 'Children 0-17', 'Under Five', 'School Age', 'Priority'];
    const rows = filteredBarangayRows.map(([barangay, data]) => [
      barangay,
      data.count || 0,
      data.children_total || 0,
      data.under_five_total || 0,
      data.school_age_total || 0,
      data.planning_priority || 'standard',
    ]);
    const csvContent = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(selectedAnalysis.title || 'population-summary').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintSummary = () => {
    if (!selectedAnalysis) return;
    const printWindow = window.open('', '_blank', 'width=1024,height=768');
    if (!printWindow) return;
    const summaryRows = filteredBarangayRows
      .map(
        ([barangay, data]) => `
          <tr>
            <td>${escapeHtml(barangay)}</td>
            <td>${escapeHtml(formatNumber(data.count))}</td>
            <td>${escapeHtml(formatNumber(data.children_total))}</td>
            <td>${escapeHtml(formatNumber(data.under_five_total))}</td>
            <td>${escapeHtml(formatNumber(data.school_age_total))}</td>
            <td>${escapeHtml((data.planning_priority || 'standard').toUpperCase())}</td>
          </tr>
        `
      )
      .join('');

    printWindow.document.write(`
      <html>
        <head>
          <title>${escapeHtml(selectedAnalysis.title)} - CSWDO Population Summary</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; }
            h1 { margin: 0 0 6px; font-size: 22px; }
            p { margin: 0 0 14px; color: #475569; font-size: 13px; }
            .cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 16px 0 22px; }
            .card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px; }
            .card span { display: block; font-size: 11px; text-transform: uppercase; color: #64748b; }
            .card strong { display: block; margin-top: 6px; font-size: 20px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-size: 12px; }
            th { background: #f8fafc; }
          </style>
        </head>
        <body>
          <h1>${escapeHtml(selectedAnalysis.title)}</h1>
          <p>CSWDO Lucena City · Academic Year ${escapeHtml(selectedAnalysis.academic_year_name || 'N/A')} · Generated ${escapeHtml(new Date().toLocaleString())}</p>
          <div class="cards">
            <div class="card"><span>Total Population</span><strong>${escapeHtml(formatNumber(totalPopForModal))}</strong></div>
            <div class="card"><span>Children (0–17)</span><strong>${escapeHtml(formatNumber(modalChildTotal))}</strong></div>
            <div class="card"><span>Under Five</span><strong>${escapeHtml(formatNumber(modalUnderFiveTotal))}</strong></div>
            <div class="card"><span>Barangays</span><strong>${escapeHtml(formatNumber(barangayRows.length))}</strong></div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Barangay</th>
                <th>Total Pop.</th>
                <th>Children (0–17)</th>
                <th>Under 5</th>
                <th>School Age</th>
                <th>Priority</th>
              </tr>
            </thead>
            <tbody>${summaryRows}</tbody>
          </table>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Clean Page Header */}
      <section className="lgu-card rounded-2xl border border-slate-200 bg-white px-5 py-5 shadow-sm sm:px-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0f4b94]">CHO Population Data</p>
              {!isAdmin && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  View Only
                </span>
              )}
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Population Data</h1>
            <p className="mt-1 text-sm text-slate-500">
              {isAdmin
                ? 'Manage the approved city population basis and inspect archived history.'
                : 'Review the approved city population basis and archived submissions.'}
            </p>
          </div>
          <div className="w-full md:w-64">
            <label className="block">
              <span className="text-xs font-semibold text-slate-500">Academic Year</span>
              <select
                value={selectedAcademicYear}
                onChange={(event) => {
                  setSelectedAcademicYear(event.target.value);
                  setSelectedAnalysis(null);
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none transition focus:border-[#0f4b94] focus:ring-2 focus:ring-blue-100"
              >
                {academicYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}{year.is_active ? ' (Active)' : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </section>

      {loading && (
        <LoadingState title="Loading population data..." message="Fetching approved datasets and submission history." />
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-rose-700 shadow-sm">
          <p className="font-semibold">Population data could not be loaded</p>
          <p className="mt-1 text-sm">{error}</p>
        </div>
      )}

      {actionState && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-5 py-4 text-sky-900 shadow-sm" role="status" aria-live="polite">
          <div className="flex items-center gap-3">
            <LoadingSpinner className="h-5 w-5 text-sky-700" />
            <div>
              <p className="text-sm font-bold">{actionState.title}</p>
              <p className="text-xs text-sky-700">{actionState.message}</p>
            </div>
          </div>
        </div>
      )}

      {feedback && !actionState && (
        <div
          className={`rounded-xl border px-5 py-4 shadow-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
          role={feedback.type === 'success' ? 'status' : 'alert'}
          aria-live="polite"
        >
          <p className="text-sm font-bold">{feedback.title}</p>
          <p className="mt-0.5 text-xs opacity-90">{feedback.message}</p>
        </div>
      )}

      {!loading && !error && (
        <>
          {/* Compact KPI Strip */}
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <StatCard
              label={isViewingActiveYear ? 'Active Basis' : 'Selected Year Basis'}
              value={activeBasisList.length ? 'Ready' : 'None'}
              accent="green"
              hint={selectedAcademicYearRecord?.name || 'Selected academic year'}
            />
            <StatCard
              label="Total Population"
              value={formatNumber(totals.population)}
              accent="blue"
              hint={`${formatNumber(totals.records)} validated records`}
            />
            {isAdmin ? (
              <StatCard
                label="Pending Approval"
                value={formatNumber(pendingData.length)}
                accent="amber"
                hint="Forwarded by City Planning"
              />
            ) : (
              <StatCard
                label="Access Level"
                value="View Only"
                accent="slate"
                hint="Managed by CSWDO Admin"
              />
            )}
            <StatCard
              label="Archived Files"
              value={formatNumber(historyData.length)}
              accent="slate"
              hint="Saved in submission history"
            />
          </div>

          {/* Pending Approval Queue (Admin Only) */}
          {isAdmin && pendingData.length > 0 && (
            <section className={`lgu-card rounded-2xl border border-amber-200 bg-white p-5 shadow-sm sm:p-6 ${isPendingPopulationFocus ? 'notification-focus-ring' : ''}`}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Pending Approval</h2>
                  <p className="text-xs text-slate-500">Validated by City Planning and awaiting CSWDO Admin decision.</p>
                </div>
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                  {pendingData.length} waiting
                </span>
              </div>

              <div className="mt-4 space-y-3">
                {pendingData.map((data) => (
                  <div key={data.id} className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-slate-900">{data.title}</h3>
                        <p className="mt-1 text-xs text-slate-600">
                          {data.academic_year_name || 'No academic year'} · {formatNumber(data.total_records)} records · Submitted {new Date(data.submitted_on).toLocaleDateString()}
                        </p>
                        <LatestHistoryLine item={data} />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {data.data_file && (
                          <button
                            onClick={() => handleDownload(data)}
                            disabled={isActionProcessing}
                            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            Download
                          </button>
                        )}
                        <button
                          onClick={() => handleMarkReceived(data.id)}
                          disabled={isActionProcessing}
                          className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {actionState?.key === `${data.id}-receive` ? 'Applying...' : 'Approve & Set Current'}
                        </button>
                        <button
                          onClick={() => handleRejectPopulationData(data.id)}
                          disabled={isActionProcessing}
                          className="rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                        >
                          {actionState?.key === `${data.id}-reject` ? 'Rejecting...' : 'Reject'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Active / Selected Year Population Basis */}
          <section className="lgu-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {isViewingActiveYear ? 'Current Population Basis' : `Population Basis (${selectedAcademicYearRecord?.name || 'Historical'})`}
                </h2>
                <p className="text-xs text-slate-500">
                  {isViewingActiveYear
                    ? 'Official approved CHO dataset driving citywide planning, maps, and gap analysis.'
                    : 'Archived historical population basis for the selected school year.'}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {activeBasisList.map((data) => {
                const badge = statusBadgeMeta(data.status);
                return (
                  <div key={data.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">{data.title}</h3>
                          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span><strong className="text-slate-800">{formatNumber(data.total_population)}</strong> population</span>
                          <span><strong className="text-slate-800">{formatNumber(data.total_records)}</strong> records</span>
                          <span><strong className="text-slate-800">{formatNumber(data.data_sources || 33)}</strong> barangays</span>
                          {data.received_by_cswdo_on && (
                            <span>Approved {new Date(data.received_by_cswdo_on).toLocaleDateString()}</span>
                          )}
                        </div>
                        <LatestHistoryLine item={data} />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => openAnalytics(data, 'overview')}
                          disabled={isActionProcessing}
                          className="rounded-lg bg-[#0f4b94] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-900"
                        >
                          View Analytics
                        </button>
                        {data.data_file && (
                          <button
                            onClick={() => handleDownload(data)}
                            disabled={isActionProcessing}
                            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            Download
                          </button>
                        )}
                        {isAdmin && data.status === 'current_basis' && (
                          <button
                            onClick={() => handleArchivePopulationBasis(data.id)}
                            disabled={isActionProcessing}
                            className="rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                          >
                            {actionState?.key === `${data.id}-archive` ? 'Archiving...' : 'Mark Outdated'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {activeBasisList.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center">
                  <p className="text-sm font-semibold text-slate-700">No population basis for {selectedAcademicYearRecord?.name || 'this school year'}</p>
                  <p className="mt-1 text-xs text-slate-500">Approve a forwarded CHO submission or switch academic years above.</p>
                </div>
              )}
            </div>
          </section>

          {/* Compact Collapsible CDC Adoption Tracker */}
          <PopulationAdoptionStatus key={receivedData.map((item) => `${item.id}-${item.status}`).join(',')} />

          {/* Clean Submission History */}
          <section className="lgu-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Submission History</h2>
                <p className="text-xs text-slate-500">Archived and previous population datasets preserved for audit and multi-year comparison.</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                {historyData.length} {historyData.length === 1 ? 'file' : 'files'}
              </span>
            </div>

            <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {historyData.slice(0, historyLimit).map((data) => {
                const badge = statusBadgeMeta(data.status);
                return (
                  <div key={data.id} className="flex flex-col gap-3 px-4 py-3.5 transition hover:bg-slate-50/70 md:flex-row md:items-center md:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">{data.title}</p>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        AY {data.academic_year_name || 'N/A'} · {formatNumber(data.total_population || data.total_records)} records
                        {data.received_by_cswdo_on ? ` · Approved ${new Date(data.received_by_cswdo_on).toLocaleDateString()}` : ''}
                      </p>
                      <LatestHistoryLine item={data} />
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openAnalytics(data, 'overview')}
                        className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-[#0f4b94] hover:text-[#0f4b94]"
                      >
                        View History
                      </button>
                    </div>
                  </div>
                );
              })}

              {!historyData.length && (
                <div className="px-6 py-8 text-center text-sm text-slate-500">
                  No historical population submissions yet.
                </div>
              )}
            </div>

            {historyData.length > historyLimit && (
              <div className="mt-3 text-center">
                <button
                  type="button"
                  onClick={() => setHistoryLimit(historyLimit + 8)}
                  className="text-xs font-semibold text-[#0f4b94] hover:underline"
                >
                  Show more submissions
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {/* Clean Tabbed Population Analytics Modal */}
      {selectedAnalysis && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:p-5"
          onClick={(e) => { if (e.target === e.currentTarget) setSelectedAnalysis(null); }}
        >
          <div className="lgu-card flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            {/* Sticky Modal Header */}
            <div className="border-b border-slate-200 bg-slate-50/90 px-5 py-4 sm:px-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0f4b94]">Population Analytics</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeMeta(selectedAnalysis.status).cls}`}>
                      {statusBadgeMeta(selectedAnalysis.status).label}
                    </span>
                  </div>
                  <h2 className="mt-1 truncate text-xl font-bold text-slate-900">{selectedAnalysis.title}</h2>
                  <p className="text-xs text-slate-500">Academic Year {selectedAnalysis.academic_year_name || 'N/A'} · Validated CHO Dataset</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={handleExportBarangayCsv}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Export CSV
                  </button>
                  <button
                    onClick={handlePrintSummary}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                  >
                    Print
                  </button>
                  <button
                    onClick={() => setSelectedAnalysis(null)}
                    aria-label="Close analytics modal"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
                  >
                    Close
                  </button>
                </div>
              </div>

              {/* Modal Tabs */}
              <div className="mt-4 flex gap-2 border-t border-slate-200/70 pt-3">
                {[
                  { id: 'overview', label: 'Overview & Charts' },
                  { id: 'barangays', label: `Barangay Breakdown (${barangayRows.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setModalTab(tab.id)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                      modalTab === tab.id
                        ? 'bg-[#0f4b94] text-white shadow-xs'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
              {analysis.error && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
                  <strong>Note:</strong> {analysis.error}
                </div>
              )}

              {/* 4 Clean KPI Cards */}
              <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Total Population" value={formatNumber(totalPopForModal)} accent="blue" />
                <StatCard label="Children (0–17)" value={formatNumber(modalChildTotal)} accent="green" />
                <StatCard label="Under Five (0–4)" value={formatNumber(modalUnderFiveTotal)} accent="amber" />
                <StatCard label="Barangays Covered" value={formatNumber(barangayRows.length)} accent="slate" />
              </section>

              {modalTab === 'overview' ? (
                <>
                  {/* Charts Side-by-Side */}
                  <section className="grid gap-5 lg:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">Top Barangays by Child Population</h3>
                        <span className="text-xs text-slate-400">Top {topChartBarangays.length}</span>
                      </div>
                      <div className="mt-4 h-[270px]">
                        {topChartBarangays.length > 0 ? (
                          <Bar data={barangayChildrenChartData} options={barChartOptions} />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs text-slate-500">No barangay chart data available.</div>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">Age Group Distribution</h3>
                        <span className="text-xs text-slate-400">Click slice for details</span>
                      </div>
                      <div className="mt-4 h-[270px]">
                        {ageRows.length > 0 ? (
                          <Doughnut data={ageChartData} options={doughnutOptions} />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs text-slate-500">No age distribution data available.</div>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Clean 2-Column Summary */}
                  <section className="grid gap-5 lg:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900">Highest Early Childhood (Under 5)</h3>
                        <button
                          type="button"
                          onClick={() => setModalTab('barangays')}
                          className="text-xs font-semibold text-[#0f4b94] hover:underline"
                        >
                          View all &rarr;
                        </button>
                      </div>
                      <div className="mt-3 divide-y divide-slate-100">
                        {topUnderFiveBarangays.map(([barangay, data], index) => (
                          <div key={barangay} className="flex items-center justify-between py-2.5 text-sm">
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                                {index + 1}
                              </span>
                              <span className="font-medium text-slate-800">{barangay}</span>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <span className="font-bold tabular-nums text-amber-700">{formatNumber(data.under_five_total)}</span>
                              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${priorityBadgeClass(data.planning_priority)}`}>
                                {data.planning_priority || 'standard'}
                              </span>
                            </div>
                          </div>
                        ))}
                        {!topUnderFiveBarangays.length && (
                          <p className="py-4 text-center text-xs text-slate-500">No barangay figures available.</p>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <h3 className="text-sm font-bold text-slate-900">Age Bracket Breakdown</h3>
                      <div className="mt-3 space-y-3">
                        {ageRows.map(([key, data]) => (
                          <div key={key}>
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-slate-700">{ageLabels[key] || `Age ${key}`}</span>
                              <span className="tabular-nums text-slate-500">
                                <strong className="text-slate-800">{formatNumber(data.count)}</strong> ({formatPercent(data.percentage)})
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-[#0f4b94]" style={{ width: `${Math.min(Number(data.percentage || 0), 100)}%` }} />
                            </div>
                          </div>
                        ))}
                        {!ageRows.length && (
                          <p className="py-4 text-center text-xs text-slate-500">No age breakdown available.</p>
                        )}
                      </div>
                    </div>
                  </section>
                </>
              ) : (
                /* Clean Barangay Breakdown Table */
                <section className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Barangay Planning Summary</h3>
                      <p className="text-xs text-slate-500">Showing {filteredBarangayRows.length} of {barangayRows.length} barangays</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={barangaySearch}
                        onChange={(event) => setBarangaySearch(event.target.value)}
                        placeholder="Search barangay..."
                        className="w-48 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-[#0f4b94]"
                      />
                      <select
                        value={priorityFilter}
                        onChange={(event) => setPriorityFilter(event.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-[#0f4b94]"
                      >
                        <option value="all">All priorities</option>
                        <option value="high">High priority</option>
                        <option value="medium">Medium priority</option>
                        <option value="standard">Standard</option>
                      </select>
                    </div>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Barangay</th>
                          <th className="px-4 py-2.5 text-right">Total Pop.</th>
                          <th className="px-4 py-2.5 text-right">Children (0–17)</th>
                          <th className="px-4 py-2.5 text-right">Under 5</th>
                          <th className="px-4 py-2.5 text-right">School Age</th>
                          <th className="px-4 py-2.5 text-right">Priority</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredBarangayRows.map(([barangay, data]) => (
                          <tr key={barangay} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5 font-medium text-slate-800">{barangay}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">{formatNumber(data.count)}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">{formatNumber(data.children_total)}</td>
                            <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-amber-700">{formatNumber(data.under_five_total)}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">{formatNumber(data.school_age_total)}</td>
                            <td className="px-4 py-2.5 text-right">
                              <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${priorityBadgeClass(data.planning_priority)}`}>
                                {data.planning_priority || 'standard'}
                              </span>
                            </td>
                          </tr>
                        ))}
                        {filteredBarangayRows.length === 0 && (
                          <tr>
                            <td colSpan="6" className="px-4 py-8 text-center text-xs text-slate-500">
                              No barangays match the current search or priority filter.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              <ChartInsightModal insight={activeChartInsight} onClose={() => setActiveChartInsight(null)} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default PopulationDataPage;
