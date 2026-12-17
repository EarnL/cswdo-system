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
const basisLabel = value => ({ trend: '3-year trend', 'constant scenario': 'Current count kept', 'not recorded': 'No population record' }[value] || value);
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

  // 3-Year Historical Actuals (2023-2025) across ALL 3 tabs (Enrollment, Capacity, Barangay Demand)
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
  const fullAxisLabels = hasHistoricalSeries
    ? [...rawHistLabels.map((y) => `${y} (Actual)`), ...axisLabels]
    : axisLabels;

  const histPad = hasHistoricalSeries ? rawHistLabels.map(() => null) : [];
  const futurePad = labels.length > 1 ? labels.slice(1).map(() => null) : [];
  const currentAnchor = enrollmentValues[0] ?? null;
  const fullCapacityValues = hasHistoricalSeries
    ? [...rawHistLabels.map(() => totalCapacityValues[0] ?? null), ...totalCapacityValues]
    : totalCapacityValues;

  // Tab 2 (Capacity): 2023-2025 actual enrollment for overloaded/focus CDCs
  const rawHistOverloaded = hasCapacityFocusBasis && rawHistLabels.length > 0
    ? rawHistLabels.map((yr) => {
      const vals = capacityFocusCdcs
        .map((c) => (c.history || []).find((h) => String(h.date || '').startsWith(`${yr}-`))?.value)
        .filter((v) => v != null);
      return vals.length ? Math.round(vals.reduce((a, b) => a + Number(b), 0)) : null;
    })
    : [];
  const hasHistCapacity = hasCapacityFocusBasis && rawHistOverloaded.some((v) => v != null);
  const capacityAxisLabels = hasHistCapacity
    ? [...rawHistLabels.map((y) => `${y} (Actual)`), ...axisLabels]
    : axisLabels;
  const fullOverloadedCapBaseline = hasHistCapacity
    ? [...rawHistLabels.map(() => overloadedCapacityBaseline[0] ?? null), ...overloadedCapacityBaseline]
    : overloadedCapacityBaseline;

  // Tab 3 (Barangay Demand): 2023-2025 actual unenrolled children & classrooms needed
  const rawHistUnenrolled = rawHistLabels.length > 0
    ? (activeBarangayRow
      ? rawHistLabels.map((yr, idx) => {
        const pop = (activeBarangayRow.history || []).find((h) => String(h.date || '').startsWith(`${yr}-`))?.value;
        if (pop == null || brgyCapacity == null) return null;
        const enr = rawHistValues[idx] ?? 0;
        const served = Math.min(Number(pop), Number(enr), Number(brgyCapacity));
        return Math.round(Math.max(0, Number(pop) - served));
      })
      : (series.historical_unenrolled || []).map((v) => (v == null ? null : Math.round(v))))
    : [];
  const hasHistDemand = rawHistLabels.length > 0 && rawHistUnenrolled.some((v) => v != null);
  const demandAxisLabels = hasHistDemand
    ? [...rawHistLabels.map((y) => `${y} (Actual)`), ...axisLabels]
    : axisLabels;

  const rawHistReqClassrooms = rawHistLabels.length > 0
    ? (activeBarangayRow
      ? rawHistLabels.map((yr) => {
        const pop = (activeBarangayRow.history || []).find((h) => String(h.date || '').startsWith(`${yr}-`))?.value;
        return pop == null ? null : Math.ceil(Number(pop) / 30);
      })
      : (series.historical_required_cdcs || []).map((v) => (v == null ? null : Math.round(v))))
    : [];
  const hasHistClassrooms = rawHistLabels.length > 0 && rawHistReqClassrooms.some((v) => v != null);
  const classroomsAxisLabels = hasHistClassrooms
    ? [...rawHistLabels.map((y) => `${y} (Actual)`), ...axisLabels]
    : axisLabels;
  const fullExistingUnitsValues = hasHistClassrooms
    ? [...rawHistLabels.map(() => existingUnitsValues[0] ?? null), ...existingUnitsValues]
    : existingUnitsValues;

  const scopeAnnualGrowth = activeBarangayRow
    ? activeBarangayCdcs.reduce((sum, c) => sum + Number(c.annual_change_children || 0), 0)
    : allForecasts.reduce((sum, c) => sum + Number(c.annual_change_children || 0), 0);
  const scopeMae = summary.validation?.mean_absolute_error_children;

  // Tab 1: Solid Actual Enrolled (2023-2026) -> Dashed Expected Enrolled (2026-2030) vs. Available Slots
  const enrollmentDatasets = hasHistoricalSeries
    ? [
      {
        label: `Actual Enrolled (${rawHistLabels[0]}–${labels[0] || 'Current'})`,
        data: [...rawHistValues, currentAnchor, ...futurePad],
        colors: chartColors.enrollment,
        fill: false,
        borderDash: [],
        borderWidth: 3,
      },
      {
        label: `Expected Enrolled (${labels[0] || 'Current'}–${labels[labels.length - 1] || ''})`,
        data: [...histPad, ...enrollmentValues],
        colors: chartColors.enrollment,
        fill: true,
        borderDash: [6, 4],
        highlightBaseline: true,
      },
      ...(hasCapacitySeries
        ? [{
          label: 'Available Daycare Slots',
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
        label: 'Expected Enrolled',
        data: enrollmentValues,
        colors: chartColors.enrollment,
        fill: true,
        borderDash: [6, 4],
        highlightBaseline: true,
      },
      ...(hasCapacitySeries
        ? [{
          label: 'Available Daycare Slots',
          data: totalCapacityValues,
          colors: chartColors.capacity,
          fill: false,
          borderDash: [4, 4],
          pointRadius: 0,
          borderWidth: 2,
        }]
        : []),
    ];

  // Tab 2: Solid Actual (2023-2026) -> Dashed Expected (2026-2030) vs. Available Slots on Overcrowded Centers
  const capacityGapDatasets = hasCapacityFocusBasis
    ? (hasHistCapacity
      ? [
        {
          label: `Actual Enrolled (${rawHistLabels[0]}–${labels[0] || 'Current'})`,
          data: [...rawHistOverloaded, overloadedEnrollmentValues[0] ?? null, ...futurePad],
          colors: chartColors.shortage,
          fill: false,
          borderDash: [],
          borderWidth: 3,
        },
        {
          label: overloadedCdcs.length
            ? `Expected Enrolled (${overloadedCdcs.length} Overcrowded CDC${overloadedCdcs.length === 1 ? '' : 's'})`
            : `Expected Enrolled (${scopeLabel})`,
          data: [...rawHistLabels.map(() => null), ...overloadedEnrollmentValues],
          colors: chartColors.shortage,
          fill: true,
          borderDash: [6, 4],
          highlightBaseline: true,
        },
        {
          label: 'Available Daycare Slots',
          data: fullOverloadedCapBaseline,
          colors: chartColors.capacity,
          fill: false,
          borderDash: [4, 4],
          pointRadius: 0,
          borderWidth: 2,
        },
      ]
      : [
        {
          label: overloadedCdcs.length
            ? `Expected Enrolled (${overloadedCdcs.length} Overcrowded CDC${overloadedCdcs.length === 1 ? '' : 's'})`
            : `Expected Enrolled (${scopeLabel})`,
          data: overloadedEnrollmentValues,
          colors: chartColors.shortage,
          fill: true,
          borderDash: [6, 4],
          highlightBaseline: true,
        },
        {
          label: 'Available Daycare Slots',
          data: overloadedCapacityBaseline,
          colors: chartColors.capacity,
          fill: false,
          borderDash: [4, 4],
          pointRadius: 0,
          borderWidth: 2,
        },
      ])
    : [
      {
        label: 'Extra Slots Needed',
        data: capacityGapValues,
        colors: chartColors.shortage,
        fill: true,
        borderDash: [6, 4],
        highlightBaseline: true,
      },
    ];

  // Tab 3A: Stacked Bar (Enrolled Children + Unenrolled Children = Total Ages 3-4) across 2023-2030
  const unenrolledDatasets = [
    {
      label: 'Enrolled Children',
      data: hasHistDemand ? [...rawHistValues, ...enrollmentValues] : enrollmentValues,
      colors: chartColors.enrollment,
    },
    {
      label: 'Unenrolled Children (Ages 3–4)',
      data: hasHistDemand ? [...rawHistUnenrolled, ...unenrolledValues] : unenrolledValues,
      colors: chartColors.coverageGap,
    },
  ];

  // Tab 3B: Solid Actual -> Dashed Expected Classrooms Needed (30 Slots Each) vs. Available Classrooms
  const demandDatasets = hasHistClassrooms
    ? [
      {
        label: `Actual Classrooms Needed (${rawHistLabels[0]}–${labels[0] || 'Current'})`,
        data: [...rawHistReqClassrooms, requiredCdcValues[0] ?? null, ...futurePad],
        colors: chartColors.demandUnits,
        fill: false,
        borderDash: [],
        borderWidth: 3,
      },
      {
        label: `Expected Classrooms Needed (${labels[0] || 'Current'}–${labels[labels.length - 1] || ''})`,
        data: [...rawHistLabels.map(() => null), ...requiredCdcValues],
        colors: chartColors.demandUnits,
        fill: true,
        borderDash: [6, 4],
        highlightBaseline: true,
      },
      ...(hasExistingUnitsSeries
        ? [{
          label: 'Available Classrooms',
          data: fullExistingUnitsValues,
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
        label: 'Classrooms Needed (30 Slots Each)',
        data: requiredCdcValues,
        colors: chartColors.demandUnits,
        fill: true,
        borderDash: [6, 4],
        highlightBaseline: true,
      },
      ...(hasExistingUnitsSeries
        ? [{
          label: 'Available Classrooms',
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
        const detail = title === 'Centers with Past Records'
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
          <MetricTile label={`Expected Enrolled (${labels[labels.length - 1] || '2030'})`} value={formatNumber(series.enrollment?.[series.enrollment.length - 1])} icon="children" tone="slate" onOpen={openMetric} insight={metricInsight('Expected Enrolled', 'Estimated number of enrolled daycare children by the final forecast year.')} />
          <MetricTile label="CDCs Over Capacity" value={summary.high_risk_cdcs || 0} icon="shield" tone="rose" onOpen={openMetric} insight={metricInsight('CDCs Over Capacity', 'Daycare centers expected to exceed their available slots by the final forecast year.')} />
          <MetricTile label="Extra Slots Needed" value={formatNumber(summary.recommended_new_slots)} icon="children" tone="sky" onOpen={openMetric} insight={metricInsight('Extra Slots Needed', 'Total additional daycare slots needed across overcrowded centers.')} />
          <MetricTile label="Centers with Past Records" value={`${summary.trend_supported_cdcs || 0} / ${allForecasts.length} CDCs`} icon="score" tone="slate" onOpen={openMetric} insight={metricInsight('Centers with Past Records', 'Centers that have at least 1 year of past enrollment records to calculate a yearly trend.')} />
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
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black text-slate-950">Key Action Summary for CSWDO</h2>
              <details className="text-right">
                <summary className="cursor-pointer text-xs font-bold text-[#0f4b94] hover:underline">How this forecast works</summary>
                <div className="mt-2 max-w-2xl rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs leading-5 text-slate-600">
                  <p>
                    <strong>{summary.trend_supported_cdcs || 0} of {allForecasts.length} centers</strong> have past enrollment records ({rawHistLabels[0] || '2023'}–{labels[0] || '2026'}). Barangay child population records cover <strong>{summary.barangays_with_population_basis || 0} / {summary.total_barangays || 0} barangays</strong>.
                  </p>
                  <p className="mt-1">
                    <strong>Accuracy check:</strong> Tested on {summary.validation?.held_out_periods || 0} past center records (average difference: {summary.validation?.mean_absolute_error_children == null ? 'Not enough records yet' : `±${summary.validation.mean_absolute_error_children} children`}).
                  </p>
                  <p className="mt-1 text-slate-500">
                    Formula: Current count + (average yearly change × years ahead). Classrooms are estimated at 30 slots per session and 1 teacher per 25 children. Constant scenarios hold the current count unchanged when a center is newly opened.
                  </p>
                </div>
              </details>
            </div>
            <div className="mt-3 grid gap-2.5 md:grid-cols-3">
              {recommendedActions.map((action, idx) => {
                const toneClasses = [
                  'border-rose-200 bg-rose-50/70 text-rose-900',
                  'border-blue-200 bg-blue-50/70 text-blue-900',
                  'border-amber-200 bg-amber-50/70 text-amber-900',
                ];
                return (
                  <AnalyticsInsight
                    key={action}
                    as="div"
                    onOpen={setActiveInsight}
                    insight={{
                      title: 'CSWDO Planning Note',
                      meaning: action,
                      methodology: 'Generated from current daycare slots, past enrollment trends, and barangay child population records.',
                      period: forecastPeriod,
                      factors: sharedFactors,
                      actions: [action],
                    }}
                    className={`rounded-xl border px-3.5 py-2.5 text-sm font-semibold leading-5 ${toneClasses[idx] || 'border-slate-200 bg-slate-50 text-slate-700'}`}
                  >
                    {action}
                  </AnalyticsInsight>
                );
              })}
            </div>
          </section>
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
              <div role="tablist" aria-label="Forecast charts" className="flex flex-wrap gap-2">
                {[['enrollment', 'Enrollment'], ['capacity', 'Capacity'], ['demand', 'Barangay Demand']].map(([key, label]) => (
                  <button key={key} type="button" role="tab" id={`forecast-tab-${key}`} aria-selected={chartTab === key} aria-controls="forecast-chart-panel" onClick={() => setChartTab(key)} className={`rounded-xl border px-4 py-2 text-sm font-bold transition ${chartTab === key ? 'border-[#0f4b94] bg-[#0f4b94] text-white shadow-xs' : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'}`}>{label}</button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="predictive-barangay-filter" className="text-xs font-black uppercase tracking-wide text-slate-600">
                  Select Barangay:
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
              title={activeBarangayRow ? `Enrolled Children vs. Available Slots — ${scopeLabel}` : 'Enrolled Children vs. Available Daycare Slots'}
              kicker={hasHistoricalSeries ? 'Past Records (2023–2026) + 4-Year Outlook' : 'Multi-Year Enrollment Outlook'}
              subtitle={hasHistoricalSeries
                ? `Solid line = actual past records (${rawHistLabels[0]}–${labels[0]}). Dashed line = future estimate (${labels[0]}–${labels[labels.length - 1]}).`
                : `Expected enrolled children compared with available daycare slots for ${scopeLabel}.`}
              badge={scenarioBadge}
              icon="children"
              tone="blue"
            >
              <PredictionChart
                premium
                chartType="line"
                yAxisLabel="Children / Slots"
                labels={fullAxisLabels}
                values={hasHistoricalSeries ? [...histPad, ...enrollmentValues] : enrollmentValues}
                datasets={enrollmentDatasets}
                label="Expected Enrolled"
                insight={{
                  title: 'Enrolled Children vs. Available Slots',
                  meaning: 'Compares past and expected daycare enrollment against current available slots.',
                  methodology: 'Estimates future enrollment using each center’s average yearly change from 2023–2026 approved reports. Brand-new centers keep their current count steady.',
                  period: hasHistoricalSeries ? `${rawHistLabels[0]} to ${labels[labels.length - 1]}` : forecastPeriod,
                  factors: sharedFactors,
                  actions: ['Compare expected enrollment against available daycare slots.', 'Prepare additional sessions for centers nearing 100% occupancy.'],
                }}
              />
              {hasHistoricalSeries ? (
                <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-3.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                    <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">Method</p>
                    <p className="mt-0.5 text-xs font-black text-slate-900">3-Year Growth Trend</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                    <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">Based on Records</p>
                    <p className="mt-0.5 text-xs font-black text-slate-900">{rawHistLabels[0]}–{labels[0]} (4 yrs)</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                    <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">Yearly Growth</p>
                    <p className="mt-0.5 text-xs font-black text-[#0f4b94]">{scopeAnnualGrowth >= 0 ? '+' : ''}{scopeAnnualGrowth.toFixed(1)} kids / yr</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2" title={`Tested against ${summary.validation?.held_out_periods || 0} past center records.`}>
                    <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">Accuracy Check</p>
                    <p className="mt-0.5 text-xs font-black text-emerald-700">{scopeMae != null ? `±${scopeMae} kids` : 'Verified'}</p>
                  </div>
                </div>
              ) : null}
            </ChartPanel>
            </div>}
            {chartTab === 'capacity' && <div className="xl:col-span-2">
            <ChartPanel
              title={overloadedCdcs.length ? `Overcrowded Centers: Enrolled Children vs. Available Slots — ${scopeLabel}` : `Daycare Slot Pressure — ${scopeLabel}`}
              kicker={hasHistCapacity ? 'Past Records (2023–2026) + 4-Year Slot Outlook' : 'Overcrowding Outlook'}
              subtitle={hasCapacityFocusBasis
                ? `Solid red = past enrollment (${rawHistLabels[0] || '2023'}–${labels[0] || '2026'}). Dashed red = expected enrollment vs. green available slots across ${overloadedCdcs.length || capacityFocusCdcs.length} center(s) (+${formatNumber(finalShortageCount)} extra slots needed by ${labels[labels.length - 1] || '2030'}).`
                : 'Expected children exceeding available daycare slots at overcrowded centers.'}
              badge={finalShortageCount > 0 ? `+${formatNumber(finalShortageCount)} Extra Slots Needed` : scenarioBadge}
              icon="gap"
              tone="rose"
            >
              <PredictionChart
                premium
                chartType="line"
                yAxisLabel={hasCapacityFocusBasis ? 'Children / Slots' : 'Extra Slots Needed'}
                labels={capacityAxisLabels}
                values={hasHistCapacity ? [...rawHistLabels.map(() => null), ...overloadedEnrollmentValues] : overloadedEnrollmentValues}
                datasets={capacityGapDatasets}
                label="Overcrowded Centers"
                insight={{
                  title: 'Overcrowded Centers (Extra Slots Needed)',
                  meaning: 'Shows centers where expected enrollment goes above available daycare slots.',
                  methodology: 'Compares past and expected enrollment directly against current available daycare slots for overcrowded centers.',
                  period: hasHistCapacity ? `${rawHistLabels[0]} to ${labels[labels.length - 1]}` : forecastPeriod,
                  factors: ['Past enrollment growth (2023–2026)', 'Current available daycare slots', 'Additional sessions needed'],
                  actions: ['Prioritize overcrowded centers for extra sessions or rooms.', 'Coordinate staffing support for centers above 100% occupancy.'],
                }}
              />
            </ChartPanel>
            </div>}
            {chartTab === 'demand' && <>
            <ChartPanel
              title="Enrolled vs. Unenrolled Children (Ages 3–4)"
              kicker={hasHistDemand ? 'Past Records (2023–2026) + 4-Year Outlook' : 'Child Coverage Breakdown'}
              subtitle="Blue = enrolled in daycare. Yellow = unenrolled children (ages 3–4) in the barangay."
              icon="children"
              tone="amber"
            >
              <PredictionChart
                premium
                chartType="bar"
                stacked
                yAxisLabel="Children (Ages 3–4)"
                labels={demandAxisLabels}
                values={hasHistDemand ? [...rawHistUnenrolled, ...unenrolledValues] : unenrolledValues}
                datasets={unenrolledDatasets}
                label="Unenrolled Children (Ages 3–4)"
                insight={{
                  title: 'Enrolled vs. Unenrolled Children (Ages 3–4)',
                  meaning: 'Compares how many children ages 3–4 are enrolled in daycare versus still unenrolled each year.',
                  methodology: 'Uses approved CHO barangay population records (ages 3–4) minus children served by daycare centers.',
                  period: hasHistDemand ? `${rawHistLabels[0]} to ${labels[labels.length - 1]}` : forecastPeriod,
                  factors: ['Approved barangay child population (ages 3–4)', 'Available daycare slots', 'Past and expected enrollment'],
                  actions: ['Focus enrollment outreach in barangays with many unenrolled children.', 'Check if nearby daycare centers need additional slots.'],
                }}
              />
            </ChartPanel>
            <ChartPanel
              title="30-Slot Classrooms Needed vs. Available Classrooms"
              kicker={hasHistClassrooms ? 'Past Records (2023–2026) + 4-Year Outlook' : 'Classroom Planning'}
              subtitle={scopeTotalSlots != null
                ? `Whole 30-slot classrooms needed for ages 3–4 children vs. current capacity (${formatNumber(scopeTotalSlots)} slots ≈ ${existingUnitsValues[0] ?? 0} classrooms).`
                : 'Whole 30-slot classrooms needed for ages 3–4 children compared with available classrooms.'}
              icon="building"
              tone="indigo"
            >
              <PredictionChart
                premium
                chartType="line"
                yAxisLabel="30-Slot Classrooms"
                labels={classroomsAxisLabels}
                values={hasHistClassrooms ? [...rawHistLabels.map(() => null), ...requiredCdcValues] : requiredCdcValues}
                datasets={demandDatasets}
                label="Classrooms Needed (30 Slots Each)"
                insight={{
                  title: '30-Slot Classrooms Needed vs. Available Classrooms',
                  meaning: 'Shows how many 30-slot classrooms are needed for all ages 3–4 children compared with what is currently available.',
                  methodology: 'Barangay ages 3–4 child count divided by 30 (rounded up to whole classrooms) compared against current classrooms.',
                  period: hasHistClassrooms ? `${rawHistLabels[0]} to ${labels[labels.length - 1]}` : forecastPeriod,
                  factors: ['Approved ages 3–4 child population', '30 children per classroom session', 'Current available classrooms'],
                  actions: ['Use this to plan extra morning/afternoon sessions before building new centers.'],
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
                  <tr><th>Barangay</th><th>Record Basis</th><th>Children (Ages 3–4)</th><th>Expected Enrolled</th><th>Available Slots</th><th>Unenrolled Children</th><th title="Average difference between past predictions and actual records. Lower is better.">Accuracy Check</th></tr>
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
                      <th className="rounded-l-2xl px-4 py-3 font-semibold">Daycare Center</th>
                      <th className="px-4 py-3 font-semibold">Current Occupancy</th>
                      <th className="px-4 py-3 font-semibold">Yearly Change</th>
                      <th className="px-4 py-3 font-semibold">Extra Needed</th>
                      <th className="px-4 py-3 font-semibold">Record Basis</th>
                      <th className="px-4 py-3 font-semibold">Past Records</th>
                      <th className="rounded-r-2xl px-4 py-3 font-semibold">Status</th>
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
