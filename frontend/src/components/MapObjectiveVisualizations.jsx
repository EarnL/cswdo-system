import React, { useMemo } from 'react';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip as ChartTooltip,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { getRecognitionBadgeInfo } from './LucenaMapLayers';

ChartJS.register(CategoryScale, LinearScale, BarElement, ChartTooltip, Legend);

const fmt = (val) => Number(val || 0).toLocaleString();

const OBJECTIVE_META = {
  population: {
    code: 'Objective 2a',
    title: 'Child Population and Enrollment Across Barangays',
    subtitle: 'Compare validated 3–4 year old child population against recorded CDC enrollment without clicking barangays one by one.',
  },
  demand: {
    code: 'Objective 2b',
    title: 'Mapping of Underserved Barangays',
    subtitle: 'Ranked barangays by unrecorded children aged 3–4, capacity shortages, and missing public Child Development Centers.',
  },
  utilization: {
    code: 'Objective 2c',
    title: 'Identification of Overpopulated Centers',
    subtitle: 'Centers ranked by utilization load against effective multi-session capacity (Overpopulated ≥ 100%, Near Capacity ≥ 85%).',
  },
  ratio: {
    code: 'Objective 2d',
    title: 'Assessment of Teacher-to-Child Ratios Across Barangays',
    subtitle: 'Aggregate children-per-teacher ratio across barangays benchmarked against the ECCD standard (1:25 with assistant / 1:10 solo).',
  },
  distribution: {
    code: 'Objective 2e',
    title: 'Geographic Distribution of Child Development Centers',
    subtitle: 'Distribution of registered centers, total capacity, and ECCD Recognition levels across Lucena City barangays.',
  },
};

export default function MapObjectiveVisualizations({
  viewMode = 'population',
  barangayRows = [],
  enrichedCdcs = [],
  onSelectBarangay,
  onFocusCdc,
}) {
  const meta = OBJECTIVE_META[viewMode] || OBJECTIVE_META.population;

  const computed = useMemo(() => {
    const validPopRows = barangayRows.filter((r) => r.has_population_data);
    const totalPop = validPopRows.reduce((s, r) => s + Number(r.children_0_5 || 0), 0);
    const totalEnrolled = barangayRows.reduce((s, r) => s + Number(r.enrollment || 0), 0);
    const totalGap = validPopRows.reduce((s, r) => s + Math.max(0, Number(r.children_0_5 || 0) - Number(r.enrollment || 0)), 0);
    const avgCoverage = totalPop > 0 ? Math.min(100, (totalEnrolled / totalPop) * 100) : 0;

    if (viewMode === 'population') {
      const ranked = [...validPopRows]
        .sort((a, b) => Number(b.children_0_5 || 0) - Number(a.children_0_5 || 0));
      const top10 = ranked.slice(0, 10);
      return {
        kpis: [
          { label: 'Validated Barangays', value: validPopRows.length, sub: `of ${barangayRows.length} total barangays`, tone: 'text-[#0f4b94]' },
          { label: 'Children Aged 3–4', value: fmt(totalPop), sub: 'Current population basis', tone: 'text-slate-900' },
          { label: 'Recorded CDC Enrollment', value: fmt(totalEnrolled), sub: 'Enrolled across public CDCs', tone: 'text-emerald-700' },
          { label: 'Citywide Coverage Rate', value: `${avgCoverage.toFixed(1)}%`, sub: `${fmt(totalGap)} not recorded in CDC`, tone: avgCoverage >= 65 ? 'text-emerald-700' : 'text-amber-700' },
        ],
        chartTitle: 'Top 10 Barangays: Child Population vs. CDC Enrollment',
        chartData: {
          labels: top10.map((r) => r.barangay),
          datasets: [
            {
              label: 'Children Aged 3–4',
              data: top10.map((r) => Number(r.children_0_5 || 0)),
              backgroundColor: 'rgba(15, 75, 148, 0.85)',
              borderRadius: 6,
            },
            {
              label: 'Recorded Enrollment',
              data: top10.map((r) => Number(r.enrollment || 0)),
              backgroundColor: 'rgba(16, 185, 129, 0.88)',
              borderRadius: 6,
            },
          ],
        },
        chartClickKeys: top10.map((r) => ({ type: 'barangay', key: r.key })),
        listTitle: 'All Barangays by Enrollment Coverage',
        rows: ranked.map((r) => {
          const pop = Number(r.children_0_5 || 0);
          const enr = Number(r.enrollment || 0);
          const cov = pop > 0 ? Math.min(100, (enr / pop) * 100) : 0;
          return {
            id: r.key,
            type: 'barangay',
            key: r.key,
            name: r.barangay,
            sub: `${fmt(enr)} enrolled of ${fmt(pop)} children (ages 3–4)`,
            metric: `${cov.toFixed(1)}%`,
            pct: cov,
            barColor: cov >= 65 ? 'bg-emerald-500' : cov >= 30 ? 'bg-amber-500' : 'bg-rose-500',
            badge: cov >= 65 ? 'Higher Coverage' : cov >= 30 ? 'Watchlist' : 'Low Coverage',
            badgeClass: cov >= 65 ? 'bg-emerald-100 text-emerald-800' : cov >= 30 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800',
          };
        }),
      };
    }

    if (viewMode === 'demand') {
      const noCdcCount = validPopRows.filter((r) => Number(r.children_0_5 || 0) > 0 && (r.centers?.length || 0) === 0).length;
      const capShortCount = validPopRows.filter((r) => (r.centers?.length || 0) > 0 && Number(r.children_0_5 || 0) > Number(r.effective_capacity || 0)).length;
      const lowCovCount = validPopRows.filter((r) => Number(r.need_score || 0) >= 70).length;
      const ranked = [...validPopRows]
        .map((r) => ({
          ...r,
          gap: Math.max(0, Number(r.children_0_5 || 0) - Number(r.enrollment || 0)),
        }))
        .sort((a, b) => b.gap - a.gap);
      const top10 = ranked.slice(0, 10);
      return {
        kpis: [
          { label: 'Total Unrecorded (3–4)', value: fmt(totalGap), sub: 'Children not in CDC enrollment', tone: 'text-rose-700' },
          { label: 'High Priority Barangays', value: lowCovCount, sub: 'Low recorded coverage (≥70% gap)', tone: 'text-rose-700' },
          { label: 'No Registered CDC', value: noCdcCount, sub: 'Barangays with 3–4 pop & 0 CDC', tone: 'text-red-700' },
          { label: 'Capacity Shortage Areas', value: capShortCount, sub: 'Eligible pop exceeds CDC slots', tone: 'text-amber-700' },
        ],
        chartTitle: 'Top 10 Most Underserved Barangays (Unrecorded Children 3–4)',
        chartData: {
          labels: top10.map((r) => r.barangay),
          datasets: [
            {
              label: 'Unrecorded / Unserved Children',
              data: top10.map((r) => r.gap),
              backgroundColor: top10.map((r) => (r.centers?.length === 0 ? '#b91c1c' : r.need_score >= 70 ? '#e11d48' : '#d97706')),
              borderRadius: 6,
            },
          ],
        },
        chartClickKeys: top10.map((r) => ({ type: 'barangay', key: r.key })),
        listTitle: 'Priority Underserved Barangays Breakdown',
        rows: ranked.map((r) => {
          const noCdc = (r.centers?.length || 0) === 0;
          const capShort = !noCdc && Number(r.children_0_5 || 0) > Number(r.effective_capacity || 0);
          const cause = noCdc ? 'No CDC in Barangay' : capShort ? 'Capacity Shortage' : r.need_score >= 70 ? 'Low Enrollment Coverage' : 'Monitor';
          return {
            id: r.key,
            type: 'barangay',
            key: r.key,
            name: r.barangay,
            sub: `${fmt(r.gap)} unrecorded · ${r.centers?.length || 0} CDC(s) · ${fmt(r.effective_capacity || 0)} slots`,
            metric: `${fmt(r.gap)} gap`,
            pct: Math.min(100, Number(r.need_score || 0)),
            barColor: noCdc || r.need_score >= 70 ? 'bg-rose-500' : 'bg-amber-500',
            badge: cause,
            badgeClass: noCdc || r.need_score >= 70 ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800',
          };
        }),
      };
    }

    if (viewMode === 'utilization') {
      const ranked = [...enrichedCdcs].sort((a, b) => Number(b.utilization || 0) - Number(a.utilization || 0));
      const overCount = ranked.filter((c) => c.status === 'service_gap' || Number(c.utilization || 0) >= 100).length;
      const nearCount = ranked.filter((c) => c.status === 'near_capacity' || (Number(c.utilization || 0) >= 85 && Number(c.utilization || 0) < 100)).length;
      const withinCount = ranked.length - overCount - nearCount;
      const avgUtil = ranked.length ? ranked.reduce((s, c) => s + Number(c.utilization || 0), 0) / ranked.length : 0;
      const top10 = ranked.slice(0, 10);
      return {
        kpis: [
          { label: 'Overpopulated CDCs', value: overCount, sub: 'Exceeding session capacity', tone: 'text-rose-700' },
          { label: 'Near Capacity (≥85%)', value: nearCount, sub: 'Approaching full load', tone: 'text-amber-700' },
          { label: 'Within Capacity', value: withinCount, sub: 'Healthy slot availability', tone: 'text-emerald-700' },
          { label: 'Average Center Load', value: `${avgUtil.toFixed(1)}%`, sub: `Across ${ranked.length} CDCs`, tone: 'text-[#0f4b94]' },
        ],
        chartTitle: 'Top 10 Highest-Load Centers (Enrollment vs. Effective Capacity)',
        chartData: {
          labels: top10.map((c) => c.name.replace(/ Child Development Center$/i, '')),
          datasets: [
            {
              label: 'Enrolled Children',
              data: top10.map((c) => Number(c.enrollment || 0)),
              backgroundColor: top10.map((c) => (Number(c.utilization || 0) >= 100 ? '#dc2626' : Number(c.utilization || 0) >= 85 ? '#d97706' : '#0f4b94')),
              borderRadius: 6,
            },
            {
              label: 'Effective Capacity',
              data: top10.map((c) => Number(c.effective_capacity || 0)),
              backgroundColor: 'rgba(148, 163, 184, 0.5)',
              borderRadius: 6,
            },
          ],
        },
        chartClickKeys: top10.map((c) => ({ type: 'cdc', id: c.id, barangay: c.barangay })),
        listTitle: 'Center Capacity Load Meter',
        rows: ranked.map((c) => {
          const util = Number(c.utilization || 0);
          const rec = getRecognitionBadgeInfo(c);
          return {
            id: `cdc-${c.id}`,
            type: 'cdc',
            cdcId: c.id,
            barangay: c.barangay,
            name: c.name,
            sub: `${c.barangay} · ${fmt(c.enrollment)} / ${fmt(c.effective_capacity)} slots · ${rec.shortLabel}`,
            metric: `${util.toFixed(0)}%`,
            pct: Math.min(100, util),
            barColor: util >= 100 ? 'bg-rose-600' : util >= 85 ? 'bg-amber-500' : 'bg-emerald-500',
            badge: util >= 100 ? 'Overpopulated' : util >= 85 ? 'Near Capacity' : 'Within Capacity',
            badgeClass: util >= 100 ? 'bg-rose-100 text-rose-800' : util >= 85 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800',
          };
        }),
      };
    }

    if (viewMode === 'ratio') {
      const rowsWithRatio = barangayRows
        .filter((r) => (r.centers?.length || 0) > 0)
        .map((r) => {
          const teachers = (r.centers || []).reduce((s, c) => s + Number(c.teacher_count || 0), 0);
          const enrolled = (r.centers || []).reduce((s, c) => s + Number(c.enrollment || 0), 0);
          const ratio = teachers > 0 ? Number((enrolled / teachers).toFixed(1)) : null;
          return { ...r, teachers, enrolled, ratio };
        })
        .sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1));
      const overBenchmark = rowsWithRatio.filter((r) => r.ratio !== null && r.ratio > 25).length;
      const compliant = rowsWithRatio.filter((r) => r.ratio !== null && r.ratio <= 25).length;
      const noTeacher = rowsWithRatio.filter((r) => r.teachers === 0 && r.enrolled > 0).length;
      const totalTeachers = rowsWithRatio.reduce((s, r) => s + r.teachers, 0);
      const top10 = rowsWithRatio.filter((r) => r.ratio !== null).slice(0, 10);

      return {
        kpis: [
          { label: 'Recorded Teachers/CDWs', value: fmt(totalTeachers), sub: 'Across barangays with CDCs', tone: 'text-[#0f4b94]' },
          { label: 'Within ECCD Ratio (≤1:25)', value: compliant, sub: 'Compliant barangays', tone: 'text-emerald-700' },
          { label: 'Above Benchmark (>1:25)', value: overBenchmark, sub: 'Needs staffing support', tone: 'text-rose-700' },
          { label: 'Missing Teacher Record', value: noTeacher, sub: 'Active enrollment, 0 logged staff', tone: 'text-amber-700' },
        ],
        chartTitle: 'Top 10 Barangays by Children-per-Teacher Ratio (ECCD Benchmark: 25)',
        chartData: {
          labels: top10.map((r) => r.barangay),
          datasets: [
            {
              label: 'Children per Teacher',
              data: top10.map((r) => r.ratio),
              backgroundColor: top10.map((r) => (r.ratio > 25 ? '#dc2626' : r.ratio > 18 ? '#d97706' : '#0f766e')),
              borderRadius: 6,
            },
          ],
        },
        chartClickKeys: top10.map((r) => ({ type: 'barangay', key: r.key })),
        listTitle: 'Barangay Teacher-to-Child Staffing Scorecard',
        rows: rowsWithRatio.map((r) => ({
          id: r.key,
          type: 'barangay',
          key: r.key,
          name: r.barangay,
          sub: `${fmt(r.enrolled)} enrolled · ${r.teachers} teacher(s)`,
          metric: r.ratio !== null ? `1 : ${r.ratio}` : 'No staff log',
          pct: r.ratio !== null ? Math.min(100, (r.ratio / 35) * 100) : 0,
          barColor: r.ratio === null ? 'bg-slate-400' : r.ratio > 25 ? 'bg-rose-600' : r.ratio > 18 ? 'bg-amber-500' : 'bg-emerald-500',
          badge: r.ratio === null ? 'Not Recorded' : r.ratio > 25 ? 'Exceeds 1:25' : 'Compliant',
          badgeClass: r.ratio === null ? 'bg-slate-100 text-slate-600' : r.ratio > 25 ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800',
        })),
      };
    }

    // 2e. distribution
    const byCenterCount = [...barangayRows].sort((a, b) => (b.centers?.length || 0) - (a.centers?.length || 0));
    const withCdc = barangayRows.filter((r) => (r.centers?.length || 0) > 0).length;
    const withoutCdc = barangayRows.length - withCdc;
    const recognizedCount = enrichedCdcs.filter((c) => c.is_accredited || c.accreditation_status === 'accredited').length;
    const top10 = byCenterCount.slice(0, 12);

    return {
      kpis: [
        { label: 'Total Registered CDCs', value: enrichedCdcs.length, sub: 'Mapped across Lucena City', tone: 'text-[#0f4b94]' },
        { label: 'Barangays With CDCs', value: withCdc, sub: `${withoutCdc} barangay(s) without CDC`, tone: 'text-emerald-700' },
        { label: 'ECCD Recognized CDCs', value: recognizedCount, sub: `${enrichedCdcs.length - recognizedCount} pending recognition`, tone: 'text-blue-700' },
        { label: 'Total Citywide Slots', value: fmt(enrichedCdcs.reduce((s, c) => s + Number(c.effective_capacity || 0), 0)), sub: 'Combined effective capacity', tone: 'text-slate-900' },
      ],
      chartTitle: 'Geographic Distribution: Registered CDCs per Barangay',
      chartData: {
        labels: top10.map((r) => r.barangay),
        datasets: [
          {
            label: 'Registered CDCs',
            data: top10.map((r) => r.centers?.length || 0),
            backgroundColor: top10.map((r) => ((r.centers?.length || 0) > 0 ? '#0f4b94' : '#e2e8f0')),
            borderRadius: 6,
          },
        ],
      },
      chartClickKeys: top10.map((r) => ({ type: 'barangay', key: r.key })),
      listTitle: 'Registered CDC Directory & ECCD Recognition Status',
      rows: enrichedCdcs.map((c) => {
        const rec = getRecognitionBadgeInfo(c);
        const util = Number(c.utilization || 0);
        return {
          id: `dist-${c.id}`,
          type: 'cdc',
          cdcId: c.id,
          barangay: c.barangay,
          name: c.name,
          sub: `Barangay ${c.barangay} · ${fmt(c.enrollment)} / ${fmt(c.effective_capacity)} slots`,
          metric: rec.shortLabel,
          pct: Math.min(100, util),
          barColor: rec.dotColor === '#059669' ? 'bg-emerald-500' : rec.dotColor === '#1d4ed8' ? 'bg-blue-600' : rec.dotColor === '#0d9488' ? 'bg-teal-500' : 'bg-amber-500',
          badge: rec.label,
          badgeClass: rec.pillClass,
        };
      }),
    };
  }, [viewMode, barangayRows, enrichedCdcs]);

  const chartOptions = useMemo(() => ({
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    onClick: (_, elements) => {
      if (!elements?.length) return;
      const target = computed.chartClickKeys?.[elements[0].index];
      if (!target) return;
      if (target.type === 'cdc') {
        onFocusCdc?.(target.id, target.barangay);
      } else {
        onSelectBarangay?.(target.key);
      }
    },
    plugins: {
      legend: { position: 'top', labels: { boxWidth: 12, font: { size: 11, weight: 'bold' } } },
    },
    scales: {
      x: { beginAtZero: true, grid: { color: 'rgba(148,163,184,0.18)' }, ticks: { font: { size: 11 } } },
      y: { grid: { display: false }, ticks: { font: { size: 11, weight: 'bold' } } },
    },
  }), [computed.chartClickKeys, onSelectBarangay, onFocusCdc]);

  return (
    <section
      aria-label={`${meta.code} companion visualizations`}
      className="border-t border-slate-200 bg-slate-50/70 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="inline-flex rounded-full bg-[#0f4b94]/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#0f4b94]">
            {meta.code} · Synced Map Analytics
          </span>
          <h4 className="mt-1 text-lg font-black text-slate-950">{meta.title}</h4>
          <p className="text-xs text-slate-600">{meta.subtitle}</p>
        </div>
        <span className="text-[11px] font-semibold text-slate-500">
          Click any chart bar or list row to locate it on the map above
        </span>
      </div>

      {/* 4 Objective-Specific KPIs */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {computed.kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{kpi.label}</p>
            <p className={`mt-1 text-2xl font-black ${kpi.tone}`}>{kpi.value}</p>
            <p className="mt-0.5 text-xs text-slate-500">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Side-by-Side Companion Chart + Ranked Visual List */}
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-black uppercase tracking-wider text-slate-500">{computed.chartTitle}</p>
          <div className="mt-3 h-[340px] w-full">
            {computed.chartData?.labels?.length ? (
              <Bar data={computed.chartData} options={chartOptions} />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                No validated records available for this layer yet.
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <p className="text-xs font-black uppercase tracking-wider text-slate-500">{computed.listTitle}</p>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
              {computed.rows.length} items
            </span>
          </div>
          <div className="mt-3 max-h-[320px] space-y-2 overflow-y-auto pr-1">
            {computed.rows.length ? computed.rows.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => (row.type === 'cdc' ? onFocusCdc?.(row.cdcId, row.barangay) : onSelectBarangay?.(row.key))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-[#0f4b94]/50 hover:bg-sky-50/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-slate-900">{row.name}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{row.sub}</p>
                  </div>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-black ${row.badgeClass}`}>
                    {row.badge}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                    <div className={`h-full rounded-full ${row.barColor}`} style={{ width: `${Math.max(4, Math.min(100, row.pct))}%` }} />
                  </div>
                  <span className="text-xs font-black text-slate-800">{row.metric}</span>
                </div>
              </button>
            )) : (
              <p className="py-8 text-center text-sm text-slate-500">No items to display.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
