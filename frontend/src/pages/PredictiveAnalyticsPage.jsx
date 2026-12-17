import React, { useEffect, useState } from 'react';
import PredictionChart from '../components/PredictionChart';
import api from '../api';
import AnalyticsInsight from '../components/AnalyticsInsight';
import AppIcon from '../components/AppIcon';
import ChartInsightModal from '../components/ChartInsightModal';
import { LoadingState } from '../components/LoadingState';

const riskClasses = {
  unknown: 'border-slate-200 bg-slate-50 text-slate-700',
  high: 'border-rose-200 bg-rose-50 text-rose-800',
  medium: 'border-amber-200 bg-amber-50 text-amber-800',
  low: 'border-emerald-200 bg-emerald-50 text-emerald-800',
};

const formatNumber = (value) => value == null ? 'Not recorded' : Math.round(Number(value)).toLocaleString();
const basisLabel = value => ({ trend: 'Historical trend', 'constant scenario': 'Current count held steady', 'not recorded': 'No population basis' }[value] || value);
const currentUse = value => value == null ? 'Not recorded' : `${Math.min(100, Math.max(0, Number(value))).toFixed(1)}%`;
const formatPercent = (value) => value == null ? 'Not recorded' : `${Number(value).toFixed(1)}%`;

// Strict 1-color-per-meaning palette across ALL Predictive Analytics charts:
// Blue = Enrollment | Emerald = Existing Capacity | Rose = Capacity Shortage
// Amber = Unenrolled Coverage Gap | Indigo = 30-Slot Population Demand Units
const chartColors = {
  enrollment: {
    border: 'rgb(37, 99, 235)',
    fill: 'rgba(37, 99, 235, 0.14)',
    fillStrong: 'rgba(37, 99, 235, 0.88)',
    point: 'rgb(37, 99, 235)',
  },
  capacity: {
    border: 'rgb(5, 150, 105)',
    fill: 'rgba(5, 150, 105, 0.10)',
    fillStrong: 'rgba(5, 150, 105, 0.85)',
    point: 'rgb(5, 150, 105)',
  },
  shortage: {
    border: 'rgb(220, 38, 38)',
    fill: 'rgba(220, 38, 38, 0.14)',
    fillStrong: 'rgba(220, 38, 38, 0.88)',
    point: 'rgb(220, 38, 38)',
  },
  coverageGap: {
    border: 'rgb(217, 119, 6)',
    fill: 'rgba(217, 119, 6, 0.16)',
    fillStrong: 'rgba(245, 158, 11, 0.85)',
    point: 'rgb(217, 119, 6)',
  },
  demandUnits: {
    border: 'rgb(79, 70, 229)',
    fill: 'rgba(79, 70, 229, 0.14)',
    fillStrong: 'rgba(79, 70, 229, 0.86)',
    point: 'rgb(79, 70, 229)',
  },
};

const panelIconTone = {
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};



const MetricTile = ({ label, value, icon, tone = 'sky', insight, onOpen }) => (
  <AnalyticsInsight
    as="button"
    insight={insight}
    onOpen={onOpen}
    className={`predictive-metric text-left predictive-metric-${tone}`}
  >
    <div>
      <p>{label}</p>
      <strong>{value}</strong>
    </div>
    <span>
      <AppIcon name={icon} className="h-5 w-5" />
    </span>
  </AnalyticsInsight>
);

const ChartPanel = ({ title, kicker, subtitle, badge, icon, children, tone = 'blue' }) => (
  <div className="predictive-chart-panel">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-xs font-black uppercase tracking-wide text-[#0f4b94]">{kicker}</p>
        <h2 className="mt-1 text-lg font-black text-slate-950">{title}</h2>
        {subtitle ? <p className="mt-1 text-xs font-medium text-slate-500">{subtitle}</p> : null}
      </div>
      <div className="flex items-center gap-2">
        {badge ? (
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-600">
            {badge}
          </span>
        ) : null}
        <span className={`predictive-chart-icon border ${panelIconTone[tone] || panelIconTone.blue}`}>
          <AppIcon name={icon} className="h-5 w-5" />
        </span>
      </div>
    </div>
    {children}
  </div>
);

function PredictiveAnalyticsPage() {
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeInsight, setActiveInsight] = useState(null);
  const [chartTab, setChartTab] = useState('enrollment');
  const [selectedBarangay, setSelectedBarangay] = useState('all');
  const [barangayQuery, setBarangayQuery] = useState('');
  const [query, setQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState('all');

  useEffect(() => {
    let isMounted = true;

    async function loadForecast() {
      setLoading(true);
      setError('');

      try {
        const response = await api.get('/predictive-analytics/');
        if (isMounted) {
          setForecast(response.data);
        }
      } catch (err) {
        if (isMounted) {
          console.error('Failed to load predictive analytics:', err);
          setError('Failed to load predictive analytics.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadForecast();

    return () => {
      isMounted = false;
    };
  }, []);

  const summary = forecast?.summary || {};
  const dataBasis = forecast?.data_basis || {};
  const series = forecast?.chart_series || {};
  const allForecasts = forecast?.cdc_forecasts || [];
  const filteredBarangayForecasts = (forecast?.barangay_forecasts || []).filter(row =>
    `${row.barangay}`.toLowerCase().includes(barangayQuery.trim().toLowerCase()));
  const filteredForecasts = allForecasts.filter(item =>
    (riskFilter === 'all' || item.risk_level === riskFilter) &&
    `${item.cdc_name} ${item.barangay}`.toLowerCase().includes(query.trim().toLowerCase()));
  const historyLabel = item => `${item.history?.length || 0} historical records`;

  const generatedLabel = forecast?.generated_at
    ? new Date(forecast.generated_at).toLocaleString()
    : 'Latest available data';

  const recommendedActions = [
    summary.high_risk_cdcs ? `${summary.high_risk_cdcs} CDCs need a capacity review.` : 'No projected capacity overruns.',
    summary.recommended_new_slots == null ? 'Add missing capacity records to estimate slots.' : summary.recommended_new_slots ? `${summary.recommended_new_slots} extra slots projected.` : 'No extra slots projected.',
    summary.predicted_not_enrolled_total == null ? 'Complete population data to estimate the citywide gap.' : summary.predicted_not_enrolled_total ? `${summary.predicted_not_enrolled_total} potential coverage gap. Other services may serve these children.` : 'No coverage gap is projected under this scenario.',
  ];

  const forecastPeriod = series.labels?.length
    ? `${series.labels[0]} to ${series.labels[series.labels.length - 1]}`
    : `${forecast?.forecast_horizon_years || 4} forecast years`;
  const labels = series.labels || [];
  const axisLabels = labels.map((yearLabel, index) => (index === 0 ? `${yearLabel} (Current)` : `${yearLabel} (Proj.)`));
  const barangayOptions = [...(forecast?.barangay_forecasts || [])]
    .sort((a, b) => String(a.barangay || '').localeCompare(String(b.barangay || '')));
  const activeBarangayRow = selectedBarangay === 'all'
    ? null
    : barangayOptions.find((row) => String(row.barangay_id ?? row.barangay) === String(selectedBarangay)) || null;
  const activeBarangayCdcs = activeBarangayRow
    ? allForecasts.filter((c) => String(c.barangay || '').toLowerCase() === String(activeBarangayRow.barangay || '').toLowerCase())
    : [];

  const scopeLabel = activeBarangayRow ? `Barangay ${activeBarangayRow.barangay}` : 'All Lucena City';
  const brgyCapacity = activeBarangayRow
    ? (activeBarangayCdcs.length
      ? (activeBarangayCdcs.every((c) => c.effective_capacity != null)
        ? activeBarangayCdcs.reduce((sum, c) => sum + Number(c.effective_capacity || 0), 0)
        : null)
      : 0)
    : null;

  const enrollmentValues = activeBarangayRow
    ? labels.map((_, i) => {
      if (activeBarangayCdcs.length) {
        return Math.round(activeBarangayCdcs.reduce((sum, c) => sum + Number(c.forecast_points?.[i]?.projected_enrollment || 0), 0));
      }
      const pt = activeBarangayRow.forecast_points?.[i];
      return pt?.projected_enrollment == null ? 0 : Math.round(Number(pt.projected_enrollment));
    })
    : (series.enrollment || []).map(value => value == null ? null : Math.round(value));

  const capacityGapValues = activeBarangayRow
    ? labels.map((_, i) => {
      if (!activeBarangayCdcs.length) return 0;
      if (!activeBarangayCdcs.every((c) => c.effective_capacity != null)) return null;
      return Math.round(activeBarangayCdcs.reduce((sum, c) => {
        const proj = Number(c.forecast_points?.[i]?.projected_enrollment || 0);
        const cap = Number(c.effective_capacity || 0);
        return sum + Math.max(0, proj - cap);
      }, 0));
    })
    : (series.capacity_gap || []).map(value => value == null ? null : Math.round(value));

  const unenrolledValues = activeBarangayRow
    ? labels.map((_, i) => {
      const val = activeBarangayRow.forecast_points?.[i]?.coverage_gap;
      return val == null ? null : Math.round(Number(val));
    })
    : (series.predicted_unenrolled || []).map(value => value == null ? null : Math.round(value));

  const requiredCdcValues = activeBarangayRow
    ? labels.map((_, i) => {
      const pop = activeBarangayRow.forecast_points?.[i]?.eligible_children;
      return pop == null ? null : Math.ceil(Number(pop) / 30);
    })
    : (series.required_cdcs || []).map(value => value == null ? null : Math.round(value));

  const totalCapacityValues = activeBarangayRow
    ? labels.map(() => (brgyCapacity == null ? null : Math.round(brgyCapacity)))
    : (series.total_capacity || []).map(value => value == null ? null : Math.round(value));

  const existingUnitsValues = activeBarangayRow
    ? labels.map(() => (brgyCapacity == null ? null : Math.round(brgyCapacity / 30)))
    : (series.existing_capacity_units || []).map(value => value == null ? null : Math.round(Number(value)));

  const scopeCdcs = activeBarangayRow ? activeBarangayCdcs : allForecasts;
  const overloadedCdcs = scopeCdcs.filter(
    (c) => c.risk_level === 'high' || Number(c.additional_slots_needed || 0) > 0 || Number(c.projected_capacity_gap || 0) > 0,
  );
  const capacityFocusCdcs = overloadedCdcs.length ? overloadedCdcs : scopeCdcs;
  const hasCapacityFocusBasis = capacityFocusCdcs.length > 0 && capacityFocusCdcs.every((c) => c.effective_capacity != null);
  const overloadedEnrollmentValues = hasCapacityFocusBasis
    ? labels.map((_, i) => Math.round(capacityFocusCdcs.reduce((sum, c) => sum + Number(c.forecast_points?.[i]?.projected_enrollment || 0), 0)))
    : capacityGapValues;
  const overloadedCapacityBaseline = hasCapacityFocusBasis
    ? labels.map(() => Math.round(capacityFocusCdcs.reduce((sum, c) => sum + Number(c.effective_capacity || 0), 0)))
    : [];
  const finalShortageCount = capacityGapValues.length ? (capacityGapValues[capacityGapValues.length - 1] ?? 0) : 0;
  const scopeTotalSlots = totalCapacityValues.find((v) => v != null);

  const hasCapacitySeries = totalCapacityValues.some((v) => v != null);
  const hasExistingUnitsSeries = existingUnitsValues.some((v) => v != null);
  const scenarioBadge = activeBarangayRow
    ? `${scopeLabel} · ${basisLabel(activeBarangayRow.evidence_level)}`
    : summary.trend_supported_cdcs
      ? `3-Year Trend (${summary.trend_supported_cdcs}/${allForecasts.length} CDCs)`
      : `Constant Baseline (0/${allForecasts.length} CDCs)`;

  // 3-Year Historical Actuals (2023-2025) for transparent visual basis
  const rawHistLabels = series.historical_labels || [];
  const rawHistValues = activeBarangayRow
    ? rawHistLabels.map((yr) => {
      const vals = activeBarangayCdcs
        .map((c) => (c.history || []).find((h) => String(h.date || '').startsWith(`${yr}-`))?.value)
        .filter((v) => v != null);
      return vals.length ? Math.round(vals.reduce((a, b) => a + Number(b), 0)) : null;
    })
    : (series.historical_enrollment || []).map((v) => (v == null ? null : Math.round(v)));

  const hasHistoricalSeries = rawHistLabels.length > 0 && rawHistValues.some((v) => v != null);
  const enrollmentAxisLabels = hasHistoricalSeries
    ? [...rawHistLabels.map((y) => `${y} (Actual)`), ...axisLabels]
    : axisLabels;

  const histPad = hasHistoricalSeries ? rawHistLabels.map(() => null) : [];
  const futurePad = labels.length > 1 ? labels.slice(1).map(() => null) : [];
  const currentAnchor = enrollmentValues[0] ?? null;
  const fullCapacityValues = hasHistoricalSeries
    ? [...rawHistLabels.map(() => totalCapacityValues[0] ?? null), ...totalCapacityValues]
    : totalCapacityValues;

  const scopeAnnualGrowth = activeBarangayRow
    ? activeBarangayCdcs.reduce((sum, c) => sum + Number(c.annual_change_children || 0), 0)
    : allForecasts.reduce((sum, c) => sum + Number(c.annual_change_children || 0), 0);
  const scopeMae = summary.validation?.mean_absolute_error_children;

  // Tab 1: Solid Historical Actuals (2023-2026) -> Dashed Forecast (2026-2030) vs. Total Capacity
  const enrollmentDatasets = hasHistoricalSeries
    ? [
      {
        label: `Actual Enrollment (${rawHistLabels[0]}–${labels[0] || 'Current'})`,
        data: [...rawHistValues, currentAnchor, ...futurePad],
        colors: chartColors.enrollment,
        fill: false,
        borderDash: [],
        borderWidth: 3,
      },
      {
        label: `Projected Enrollment (${labels[0] || 'Current'}–${labels[labels.length - 1] || ''})`,
        data: [...histPad, ...enrollmentValues],
        colors: chartColors.enrollment,
        fill: true,
        borderDash: [6, 4],
        highlightBaseline: true,
      },
      ...(hasCapacitySeries
        ? [{
          label: 'Total Effective CDC Capacity (Baseline)',
          data: fullCapacityValues,
          colors: chartColors.capacity,
          fill: false,
          borderDash: [4, 4],
          pointRadius: 0,
          borderWidth: 2,
        }]
        : []),
    ]
    : [
      {
        label: 'Projected Enrollment',
        data: enrollmentValues,
        colors: chartColors.enrollment,
        fill: true,
        borderDash: [6, 4],
        highlightBaseline: true,
      },
      ...(hasCapacitySeries
        ? [{
          label: 'Total Effective CDC Capacity (Baseline)',
          data: totalCapacityValues,
          colors: chartColors.capacity,
          fill: false,
          borderDash: [4, 4],
          pointRadius: 0,
          borderWidth: 2,
        }]
        : []),
    ];

  // Tab 2: Double-Line Capacity Pressure Forecast (Projected Enrollment vs. Existing Capacity on Overloaded CDCs)
  const capacityGapDatasets = hasCapacityFocusBasis
    ? [
      {
        label: overloadedCdcs.length
          ? `Projected Enrollment (${overloadedCdcs.length} Overloaded CDC${overloadedCdcs.length === 1 ? '' : 's'})`
          : `Projected Enrollment (${scopeLabel})`,
        data: overloadedEnrollmentValues,
        colors: chartColors.shortage,
        fill: true,
        borderDash: [6, 4],
        highlightBaseline: true,
      },
      {
        label: overloadedCdcs.length
          ? `Existing Capacity (${overloadedCdcs.length} Overloaded CDC${overloadedCdcs.length === 1 ? '' : 's'})`
          : `Existing Capacity (${scopeLabel})`,
        data: overloadedCapacityBaseline,
        colors: chartColors.capacity,
        fill: false,
        borderDash: [4, 4],
        pointRadius: 0,
        borderWidth: 2,
      },
    ]
    : [
      {
        label: 'Projected Capacity Shortage (Extra Slots Needed)',
        data: capacityGapValues,
        colors: chartColors.shortage,
        fill: true,
        borderDash: [6, 4],
        highlightBaseline: true,
      },
    ];

  // Tab 3A: Stacked Composition Bar (Projected Enrollment + Unenrolled Coverage Gap = Total Eligible Children)
  const unenrolledDatasets = [
    {
      label: 'Projected Enrollment',
      data: enrollmentValues,
      colors: chartColors.enrollment,
    },
    {
      label: 'Unenrolled Coverage Gap',
      data: unenrolledValues,
      colors: chartColors.coverageGap,
    },
  ];

  // Tab 3B: Multi-Line Forecast (Whole 30-Slot Classrooms Needed vs. Existing Classrooms)
  const demandDatasets = [
    {
      label: 'Classrooms Needed (30 Slots Each)',
      data: requiredCdcValues,
      colors: chartColors.demandUnits,
      fill: true,
      borderDash: [6, 4],
      highlightBaseline: true,
    },
    ...(hasExistingUnitsSeries
      ? [{
        label: 'Existing Classrooms (Baseline)',
        data: existingUnitsValues,
        colors: chartColors.capacity,
        fill: false,
        borderDash: [4, 4],
        pointRadius: 0,
        borderWidth: 2,
      }]
      : []),
  ];
  const sharedFactors = [
    'Comparable approved report periods for ages 3-4',
    'Approved barangay population history, counted once per barangay',
    'Current session-adjusted capacity and utilization',
    'Evidence score measures history availability, not prediction accuracy',
  ];

  const openMetric = insight => {
    const title = insight.title;
    const items = allForecasts.filter(item => title === 'CDCs Over Capacity'
      ? item.risk_level === 'high'
      : title === 'Extra Slots Needed' ? item.additional_slots_needed > 0 : true);
    setActiveInsight({ title, period: forecastPeriod, meaning: insight.meaning,
      findings: items.length ? items.map(item => {
        const detail = title === 'Data Availability'
          ? `${historyLabel(item)} · ${basisLabel(item.evidence_level) || 'Not recorded'}`
          : title === 'Extra Slots Needed' ? `${formatNumber(item.additional_slots_needed)} extra slots`
          : `${formatNumber(item.projected_enrollment_final_year)} projected / ${formatNumber(item.effective_capacity)} capacity`;
        return `${item.cdc_name} (${item.barangay}) · ${detail}`;
      }) : ['No CDCs in this group.'] });
  };

  const metricInsight = (title, meaning, factors = [], actions = []) => ({
    title,
    meaning,
    methodology: 'Predictive analytics combines latest current data with recent historical enrollment points to create a planning forecast.',
    period: `${dataBasis.academic_year || 'Current academic year'} plus recent report history.`,
    factors,
    actions,
  });

  return (
    <div className="predictive-page space-y-4">
      <section className="predictive-hero">
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-cyan-200">Predictive Analytics</p>
          <h1 className="mt-2 text-2xl font-black text-white sm:text-3xl">Planning Outlook</h1>
          <p className="mt-2 text-sm font-semibold text-white/75">Basis: {dataBasis.academic_year || 'Current academic year'} | Projection: {forecastPeriod}</p>
          <p className="mt-1 text-xs text-white/75">Updated {generatedLabel}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricTile label="Projected Enrollment" value={formatNumber(series.enrollment?.[series.enrollment.length - 1])} icon="children" tone="slate" onOpen={openMetric} insight={metricInsight('Projected Enrollment', 'Enrollment in the final forecast year.')} />
          <MetricTile label="CDCs Over Capacity" value={summary.high_risk_cdcs || 0} icon="shield" tone="rose" onOpen={openMetric} insight={metricInsight('CDCs Over Capacity', 'Centers projected to exceed their recorded capacity in the final forecast year.')} />
          <MetricTile label="Extra Slots Needed" value={formatNumber(summary.recommended_new_slots)} icon="children" tone="sky" onOpen={openMetric} insight={metricInsight('Extra Slots Needed', 'Sum of projected shortages at individual CDCs.')} />
          <MetricTile label="Data Availability" value={`${summary.trend_supported_cdcs || 0} / ${allForecasts.length} CDCs`} icon="score" tone="slate" onOpen={openMetric} insight={metricInsight('Data Availability', 'Centers with enough comparable history for an enrollment trend. This is not prediction accuracy.')} />
        </div>
      </section>

      {error ? (
        <div className="rounded-[20px] border border-rose-200 bg-rose-50 px-4 py-4 text-sm text-rose-700">
          {error}
        </div>
      ) : null}

      {loading ? (
        <LoadingState title="Generating analytics..." message="Loading forecast, risk, and planning insights." />
      ) : (
        <>
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <h2 className="mt-1 text-xl font-black text-slate-950">Planning Priorities</h2>
              </div>

            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {recommendedActions.map((action) => (
                <AnalyticsInsight
                  key={action}
                  as="div"
                  onOpen={setActiveInsight}
                  insight={{
                    title: 'Recommended Planning Note',
                    meaning: action,
                    methodology: 'This note is generated from the forecast summary after combining current capacity, projected enrollment, and service-gap pressure.',
                    period: forecastPeriod,
                    factors: sharedFactors,
                    actions: [action],
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm font-semibold leading-6 text-slate-700"
                >
                  {action}
                </AnalyticsInsight>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-black text-slate-950">Data and reliability</h2>
            <p className="mt-2 text-sm text-slate-600">{summary.trend_supported_cdcs || 0} of {allForecasts.length} centers have comparable enrollment trends. Population coverage: {summary.barangays_with_population_basis || 0} / {summary.total_barangays || 0} barangays.</p>
            <p className="mt-2 text-sm text-slate-600">Historical checks: {summary.validation?.held_out_periods || 0} held-out periods. Average error: {summary.validation?.mean_absolute_error_children == null ? 'Not enough history to measure' : `${summary.validation.mean_absolute_error_children} children`}.</p>
            <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-blue-700">How this is calculated</summary>
            <p className="mt-2 text-sm text-slate-600">Current enrollment + (annual historical change x years ahead). Capacity and staffing stay fixed. Resource estimates use 30 slots per session and 25 children per staff member. Demand units represent total potential population demand, not new centers needed.</p>
            <p className="mt-2 text-xs text-slate-500">Constant scenarios hold the current count unchanged. Future births, migration and new facilities are not assumed. Demand represents potential need for public CDC services.</p></details>
          </section>
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div role="tablist" aria-label="Forecast charts" className="flex flex-wrap gap-2">
                {[['enrollment', 'Enrollment'], ['capacity', 'Capacity'], ['demand', 'Barangay Demand']].map(([key, label]) => (
                  <button key={key} type="button" role="tab" id={`forecast-tab-${key}`} aria-selected={chartTab === key} aria-controls="forecast-chart-panel" onClick={() => setChartTab(key)} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${chartTab === key ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600'}`}>{label}</button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="predictive-barangay-filter" className="text-xs font-black uppercase tracking-wide text-slate-600">
                  Barangay Scope:
                </label>
                <select
                  id="predictive-barangay-filter"
                  value={selectedBarangay}
                  onChange={(e) => setSelectedBarangay(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 shadow-xs focus:border-[#0f4b94] focus:outline-none"
                >
                  <option value="all">All Lucena City (Citywide)</option>
                  {barangayOptions.map((row) => (
                    <option key={row.barangay_id ?? row.barangay} value={String(row.barangay_id ?? row.barangay)}>
                      {row.barangay} ({row.cdc_count || 0} CDC{row.cdc_count === 1 ? '' : 's'})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div id="forecast-chart-panel" role="tabpanel" aria-labelledby={`forecast-tab-${chartTab}`} className="grid gap-4 xl:grid-cols-2">
            {chartTab === 'enrollment' && <div className="xl:col-span-2">
            <ChartPanel
              title={activeBarangayRow ? `Projected Enrollment vs. Total CDC Capacity — ${scopeLabel}` : 'Projected Enrollment vs. Total CDC Capacity'}
              kicker={hasHistoricalSeries ? '3-Year Historical Basis + 4-Year Forecast' : 'Multi-year enrollment trend'}
              subtitle={hasHistoricalSeries
                ? `Solid line = actual records (${rawHistLabels[0]}–${labels[0]}). Dashed line = forecast (${labels[0]}–${labels[labels.length - 1]}).`
                : `Projected enrollment vs. total effective CDC capacity for ${scopeLabel}.`}
              badge={scenarioBadge}
              icon="children"
              tone="blue"
            >
              <PredictionChart
                premium
                chartType="line"
                yAxisLabel="Children / Slots"
                labels={enrollmentAxisLabels}
                values={hasHistoricalSeries ? [...histPad, ...enrollmentValues] : enrollmentValues}
                datasets={enrollmentDatasets}
                label="Projected Enrollment"
                insight={{
                  title: 'Historical & Projected Enrollment vs. Capacity',
                  meaning: 'Shows actual 3-year historical enrollment leading into the 4-year linear trend forecast against fixed CDC capacity.',
                  methodology: 'Ordinary Least Squares linear trend fitted on 2023–2026 approved Q3 Form 7 records; centers with <1 yr history hold flat.',
                  period: hasHistoricalSeries ? `${rawHistLabels[0]} to ${labels[labels.length - 1]}` : forecastPeriod,
                  factors: sharedFactors,
                  actions: ['Compare projected enrollment against total effective capacity.', 'Prepare added sessions for CDCs exceeding 100% capacity.'],
                }}
              />
              {hasHistoricalSeries ? (
                <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-3.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                    <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">Model</p>
                    <p className="mt-0.5 text-xs font-black text-slate-900">Linear Regression</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                    <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">Historical Basis</p>
                    <p className="mt-0.5 text-xs font-black text-slate-900">{rawHistLabels[0]}–{labels[0]} (4 yrs)</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                    <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">Avg Growth</p>
                    <p className="mt-0.5 text-xs font-black text-[#0f4b94]">{scopeAnnualGrowth >= 0 ? '+' : ''}{scopeAnnualGrowth.toFixed(1)} / yr</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                    <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">Backtest MAE</p>
                    <p className="mt-0.5 text-xs font-black text-emerald-700">{scopeMae != null ? `±${scopeMae} kids` : 'Verified'}</p>
                  </div>
                </div>
              ) : null}
            </ChartPanel>
            </div>}
            {chartTab === 'capacity' && <div className="xl:col-span-2">
            <ChartPanel
              title={overloadedCdcs.length ? `Overloaded CDCs: Projected Enrollment vs. Existing Capacity — ${scopeLabel}` : `Capacity Pressure Forecast — ${scopeLabel}`}
              kicker="Over-capacity pressure trend (double-line basis)"
              subtitle={hasCapacityFocusBasis
                ? `Compares rising projected enrollment (Red) directly against existing slot capacity (Green) across ${overloadedCdcs.length || capacityFocusCdcs.length} center(s) — showing +${formatNumber(finalShortageCount)} extra slots needed by ${labels[labels.length - 1] || 'final year'}.`
                : 'Total projected children exceeding recorded capacity at overloaded centers.'}
              badge={finalShortageCount > 0 ? `+${formatNumber(finalShortageCount)} Extra Slots Needed` : scenarioBadge}
              icon="gap"
              tone="rose"
            >
              <PredictionChart
                premium
                chartType="line"
                yAxisLabel={hasCapacityFocusBasis ? 'Children / Slots' : 'Extra Slots Needed'}
                labels={axisLabels}
                values={overloadedEnrollmentValues}
                datasets={capacityGapDatasets}
                label="Projected Capacity Shortage"
                insight={{
                  title: 'Projected Capacity Shortage',
                  meaning: 'Shows the projected number of children exceeding current effective capacity across individual CDCs.',
                  methodology: 'For each CDC, projected enrollment minus recorded effective capacity (floored at zero), summed citywide by year.',
                  period: forecastPeriod,
                  factors: ['Projected enrollment growth', 'Current effective capacity', 'Additional sessions needed', 'CDC risk classifications'],
                  actions: ['Prioritize CDCs with persistent gaps.', 'Review whether added sessions can absorb demand.', 'Use staffing projections to estimate caregiver support needs.'],
                }}
              />
            </ChartPanel>
            </div>}
            {chartTab === 'demand' && <>
            <ChartPanel
              title="Coverage Composition Forecast (Ages 3–4)"
              kicker="Part-of-a-whole coverage"
              subtitle="Stacked bar showing Projected Enrollment + Unenrolled Coverage Gap = Total Eligible Children (Ages 3–4)."
              icon="children"
              tone="amber"
            >
              <PredictionChart
                premium
                chartType="bar"
                stacked
                yAxisLabel="Eligible Children (3–4)"
                labels={axisLabels}
                values={unenrolledValues}
                datasets={unenrolledDatasets}
                label="Unenrolled Coverage Gap"
                insight={{
                  title: 'Coverage Composition Forecast',
                  meaning: 'Breaks down projected ages 3–4 population into children served by CDCs versus the remaining coverage gap.',
                  methodology: 'Each barangay population projection minus the smallest of population, projected enrollment and recorded capacity. Barangays are counted once.',
                  period: forecastPeriod,
                  factors: ['Approved ages 3-4 population', 'Recorded capacity', 'Projected CDC enrollment'],
                  actions: ['Target outreach in barangays with large projected unenrolled groups.', 'Coordinate enrollment drives before peak intake periods.', 'Check whether affected CDCs need more slots or referral support.'],
                }}
              />
            </ChartPanel>
            <ChartPanel
              title="30-Slot Classrooms Needed vs. Existing Classrooms"
              kicker="Classroom demand trend (whole numbers)"
              subtitle={scopeTotalSlots != null
                ? `Compares whole 30-slot classrooms needed for projected eligible children against existing capacity (${formatNumber(scopeTotalSlots)} total slots ≈ ${existingUnitsValues[0] ?? 0} classrooms).`
                : 'Compares whole 30-slot classrooms needed for projected eligible children against existing CDC classrooms.'}
              icon="building"
              tone="indigo"
            >
              <PredictionChart
                premium
                chartType="line"
                yAxisLabel="30-Slot Classrooms"
                labels={axisLabels}
                values={requiredCdcValues}
                datasets={demandDatasets}
                label="Classrooms Needed (30 Slots Each)"
                insight={{
                  title: '30-Slot Classrooms Needed vs. Existing Classrooms',
                  meaning: 'Shows how many 30-slot classrooms/sessions are needed for all eligible children compared against existing classrooms (rounded to whole numbers).',
                  methodology: 'Projected eligible population divided by 30 (rounded up) compared with total recorded CDC capacity divided by 30 (rounded to whole classrooms).',
                  period: forecastPeriod,
                  factors: ['Projected eligible population', '30 slots per planning unit', 'Existing effective CDC capacity'],
                  actions: ['Use this as an early capacity planning signal.', 'Compare required 30-slot units with existing capacity units.', 'Review whether demand can be met through added sessions before considering new centers.'],
                }}
              />
            </ChartPanel>
            </>}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-black text-slate-950">Barangay demand and future coverage</h2>
                <p className="mt-1 text-xs text-slate-500">Projected ages 3–4 population ({filteredBarangayForecasts.length} barangays). Child counts are rounded; averages may contain decimals.</p>
              </div>
              <input
                type="search"
                aria-label="Search barangay demand"
                placeholder="Search barangay..."
                value={barangayQuery}
                onChange={event => setBarangayQuery(event.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 sm:w-60"
              />
            </div>
            <div className="mt-4 max-h-[420px] overflow-auto">
              <table className="w-full min-w-[900px] text-left text-sm [&_th]:px-4 [&_th]:py-3 [&_td]:px-4 [&_td]:py-3 [&_tbody_tr]:border-b [&_tbody_tr]:border-slate-100">
                <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                  <tr><th>Barangay</th><th>Basis</th><th>Eligible children</th><th>Projected enrollment</th><th>Capacity</th><th>Coverage gap</th><th title="Average difference between past predictions and recorded counts. Lower is better; this is not a count of individual children.">Average past error</th></tr>
                </thead>
                <tbody>
                  {filteredBarangayForecasts.map(row => { const point = row.forecast_points[row.forecast_points.length - 1]; return <tr key={row.barangay_id} className="hover:bg-slate-50/70"><td className="font-semibold text-slate-900">{row.barangay}</td><td className="text-slate-600">{basisLabel(row.evidence_level)}</td><td className="tabular-nums">{formatNumber(point.eligible_children)}</td><td className="tabular-nums">{formatNumber(point.projected_enrollment)}</td><td className="tabular-nums">{formatNumber(point.capacity)}</td><td className="font-semibold tabular-nums text-slate-900">{formatNumber(point.coverage_gap)}</td><td className="text-slate-600">{row.validation?.held_out_periods ? `${row.validation.mean_absolute_error_children} children (${row.validation.held_out_periods} periods)` : 'Not enough history'}</td></tr>; })}
                  {!filteredBarangayForecasts.length && <tr><td colSpan="7" className="py-6 text-center text-xs text-slate-500">No barangays match your search.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <section>
            <div className="predictive-table-panel">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <h2 className="text-xl font-black text-slate-950">CDC Forecasts</h2>
                <div className="flex flex-wrap gap-2">
                  <input aria-label="Search CDC or barangay" placeholder="Search CDC or barangay..." value={query} onChange={event => setQuery(event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <select aria-label="Filter by risk" value={riskFilter} onChange={event => setRiskFilter(event.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <option value="all">All risk levels</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option><option value="unknown">Unknown</option>
                  </select>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-500">Select a CDC for details. Projections for {labels[labels.length - 1] || 'the final forecast year'}.</p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[1100px] text-sm [&_td]:leading-6">
                  <thead className="bg-slate-100 text-left text-slate-600">
                    <tr>
                      <th className="rounded-l-2xl px-4 py-3 font-semibold">CDC</th>
                      <th className="px-4 py-3 font-semibold">Current use</th>
                      <th className="px-4 py-3 font-semibold">Annual change</th>
                      <th className="px-4 py-3 font-semibold">Resources</th>
                      <th className="px-4 py-3 font-semibold">Forecast basis</th>
                      <th className="px-4 py-3 font-semibold">History</th>
                      <th className="rounded-r-2xl px-4 py-3 font-semibold">Risk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredForecasts.map((item) => (
                      <AnalyticsInsight
                        key={item.cdc_id}
                        as="tr"
                        onOpen={setActiveInsight}
                        insight={{
                          title: `${item.cdc_name} Forecast Detail`,
                          meaning: 'This row summarizes the CDC forecast, including utilization, growth, staffing and demand indicators.',
                          methodology: 'Comparable approved report periods drive enrollment; barangay population is projected separately.',
                          period: forecastPeriod,
                          factors: [
                            `Current use: ${currentUse(item.current_utilization)}${item.current_utilization > 100 ? " (over capacity)" : ""}`,
                            `Annual change: ${formatPercent(item.projected_growth_rate)} of current enrollment (not compounded)`,
                            `Additional slots: ${formatNumber(item.additional_slots_needed)}`,
                            `Forecast basis: ${item.evidence_level}`,
                          ],
                          actions: item.drivers?.length ? item.drivers : ['Review this CDC if its risk level is medium or high.'],
                        }}
                        className="cursor-pointer border-b border-slate-100 transition hover:bg-sky-50/60 last:border-b-0"
                      >
                        <td className="px-4 py-3 font-semibold text-slate-800">
                          <div>{item.cdc_name}</div>
                          <div className="text-xs font-normal text-slate-500">{item.barangay}</div>
                        </td>
                        <td className="px-4 py-3">{currentUse(item.current_utilization)}{item.current_utilization > 100 && <span className="mt-1 block text-xs font-semibold text-rose-700">Over capacity</span>}</td>
                        <td className="px-4 py-3">{formatPercent(item.projected_growth_rate)}</td>
                        <td className="px-4 py-3">{formatNumber(item.additional_slots_needed)} slots, {formatNumber(item.additional_staff_needed)} staff</td>
                        <td className="px-4 py-3">{basisLabel(item.evidence_level)}</td>
                        <td className="px-4 py-3">{historyLabel(item)}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold uppercase ${riskClasses[item.risk_level] || riskClasses.unknown}`}>
                            {item.risk_level}
                          </span>
                        </td>
                      </AnalyticsInsight>
                    ))}
                  </tbody>
                </table>
                {!filteredForecasts.length ? (
                  <div className="lgu-empty-state mt-4">No CDCs match your search or risk filter.</div>
                ) : null}
              </div>
            </div>
          </section>
        </>
      )}
      <ChartInsightModal insight={activeInsight} onClose={() => setActiveInsight(null)} />
    </div>
  );
}

export default PredictiveAnalyticsPage;
