import React, { useMemo } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  PointElement,
  Tooltip as ChartTooltip,
} from 'chart.js';
import { Bar, Doughnut, Scatter } from 'react-chartjs-2';
import { getRecognitionBadgeInfo } from './LucenaMapLayers';
import { capacityStatus, centerCount } from './mapObjectives';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, PointElement, ChartTooltip, Legend);

const fmt = (val) => Number(val || 0).toLocaleString();

const OBJECTIVE_META = {
  population: {
    code: 'Objective 2a',
    title: 'Child Population and Enrollment Across Barangays',
    subtitle: 'Compare validated 3–4 year old child population against recorded CDC enrollment and citywide coverage share.',
  },
  demand: {
    code: 'Objective 2b',
    title: 'Mapping of Underserved Barangays',
    subtitle: '4-Quadrant Priority Matrix separating urgent CDC expansion targets from SNP/outreach barangays, plus top unserved gaps.',
  },
  utilization: {
    code: 'Objective 2c',
    title: 'Identification of Overpopulated Centers',
    subtitle: 'Centers ranked by utilization load against multi-session effective capacity (Overpopulated >100%, Near Capacity 85–100%).',
  },
  ratio: {
    code: 'Objective 2d',
    title: 'Assessment of Teacher-to-Child Ratios Across Barangays',
    subtitle: 'Aggregate children-per-teacher ratios benchmarked against ECCD thresholds (≤1:10 solo, >1:10–25 with aide/sessions, >1:25 overloaded).',
  },
  distribution: {
    code: 'Objective 2e',
    title: 'Geographic Distribution of Child Development Centers',
    subtitle: 'Registered centers across barangays, slot distribution, and official ECCD Recognition levels (Levels 1–3).',
  },
};

const INSIGHT_TONES = {
  danger: 'border-rose-200 bg-rose-50/70 text-rose-950',
  warning: 'border-amber-200 bg-amber-50/70 text-amber-950',
  success: 'border-emerald-200 bg-emerald-50/70 text-emerald-950',
  info: 'border-sky-200 bg-sky-50/70 text-sky-950',
  neutral: 'border-slate-200 bg-white text-slate-900',
};

const INSIGHT_BADGE_TONES = {
  danger: 'bg-rose-100 text-rose-800',
  warning: 'bg-amber-100 text-amber-800',
  success: 'bg-emerald-100 text-emerald-800',
  info: 'bg-sky-100 text-sky-800',
  neutral: 'bg-slate-100 text-slate-700',
};

// Draws vertical dashed benchmark lines (e.g., 1:10 solo & 1:25 ECCD standard, or 85% & 100% capacity)
function createVerticalThresholdPlugin(lines = []) {
  return {
    id: 'verticalThresholdLines',
    afterDatasetsDraw(chart) {
      if (!lines.length || !chart.chartArea) return;
      const { ctx, chartArea: { top, bottom }, scales: { x } } = chart;
      if (!x) return;
      ctx.save();
      lines.forEach((line) => {
        const px = x.getPixelForValue(line.value);
        if (!Number.isFinite(px) || px < x.left || px > x.right) return;
        ctx.beginPath();
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = line.color;
        ctx.moveTo(px, top);
        ctx.lineTo(px, bottom);
        ctx.stroke();
        ctx.setLineDash([]);

        // Draw crisp label pill at top of threshold line
        ctx.font = '700 10px Inter, system-ui, sans-serif';
        const textWidth = ctx.measureText(line.label).width;
        const boxW = textWidth + 10;
        const boxX = Math.min(Math.max(px - boxW / 2, x.left + 2), x.right - boxW - 2);
        const boxY = top + (line.offsetY || 2);
        ctx.fillStyle = line.bg || '#ffffff';
        ctx.strokeStyle = line.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(boxX, boxY, boxW, 17, 4) : ctx.rect(boxX, boxY, boxW, 17);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = line.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(line.label, boxX + boxW / 2, boxY + 8.5);
      });
      ctx.restore();
    },
  };
}

// Draws 4 tinted decision quadrants + corner labels + top 4 priority barangay labels on the Scatter Plot
function createPriorityQuadrantPlugin(xMid, yMid = 65, highlightPoints = []) {
  return {
    id: 'priorityQuadrants',
    beforeDatasetsDraw(chart) {
      const { ctx, chartArea, scales: { x, y } } = chart;
      if (!chartArea || !x || !y) return;
      const { left, right, top, bottom } = chartArea;
      const xSplit = Math.min(Math.max(x.getPixelForValue(xMid), left), right);
      const ySplit = Math.min(Math.max(y.getPixelForValue(yMid), top), bottom);

      ctx.save();
      // Bottom-Right: High Pop + Low Coverage (URGENT: New CDC / Expansion)
      ctx.fillStyle = 'rgba(225, 29, 72, 0.08)';
      ctx.fillRect(xSplit, ySplit, right - xSplit, bottom - ySplit);
      // Bottom-Left: Smaller Pop + Low Coverage (SNP / Outreach)
      ctx.fillStyle = 'rgba(217, 119, 6, 0.07)';
      ctx.fillRect(left, ySplit, xSplit - left, bottom - ySplit);
      // Top-Right: High Pop + High Coverage (High Impact - Monitor Capacity)
      ctx.fillStyle = 'rgba(16, 185, 129, 0.06)';
      ctx.fillRect(xSplit, top, right - xSplit, ySplit - top);
      // Top-Left: Smaller Pop + High Coverage (Stable)
      ctx.fillStyle = 'rgba(14, 165, 233, 0.05)';
      ctx.fillRect(left, top, xSplit - left, ySplit - top);

      // Dashed divider lines
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
      ctx.lineWidth = 1.25;
      ctx.moveTo(xSplit, top);
      ctx.lineTo(xSplit, bottom);
      ctx.moveTo(left, ySplit);
      ctx.lineTo(right, ySplit);
      ctx.stroke();
      ctx.setLineDash([]);

      // Quadrant corner labels
      ctx.font = '700 10px Inter, system-ui, sans-serif';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#0369a1';
      ctx.fillText('Stable Coverage', left + 6, top + 6);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#047857';
      ctx.fillText('Well-Served (Monitor Load)', right - 6, top + 6);

      ctx.textBaseline = 'bottom';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#b45309';
      ctx.fillText('SNP / Outreach Target', left + 6, bottom - 6);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#be123c';
      ctx.fillText('URGENT: New CDC / Expansion', right - 6, bottom - 6);
      ctx.restore();
    },
    afterDatasetsDraw(chart) {
      if (!highlightPoints.length) return;
      const { ctx, chartArea, scales: { x, y } } = chart;
      if (!chartArea || !x || !y) return;
      ctx.save();
      ctx.font = '700 10px Inter, system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      highlightPoints.forEach((pt, idx) => {
        const px = x.getPixelForValue(pt.x);
        const py = y.getPixelForValue(pt.y);
        if (!Number.isFinite(px) || !Number.isFinite(py)) return;
        const alignRight = px > chartArea.right - 90;
        ctx.textAlign = alignRight ? 'right' : 'left';
        const labelX = alignRight ? px - 8 : px + 8;
        const labelY = Math.max(chartArea.top + 12, Math.min(chartArea.bottom - 18, py + (idx % 2 === 0 ? -9 : 9)));
        ctx.fillStyle = '#0f172a';
        ctx.fillText(pt.barangay, labelX, labelY);
      });
      ctx.restore();
    },
  };
}

function DoughnutWithSummary({ title, subtitle, chartData, centerValue, centerLabel, legendItems = [] }) {
  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    cutout: '64%',
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx) => {
            const total = ctx.dataset.data.reduce((a, b) => a + Number(b || 0), 0);
            const pct = total > 0 ? ((Number(ctx.parsed || 0) / total) * 100).toFixed(1) : '0.0';
            return `${ctx.label}: ${fmt(ctx.parsed)} (${pct}%)`;
          },
        },
      },
    },
  }), []);

  const hasData = (chartData?.datasets?.[0]?.data || []).some((v) => Number(v) > 0);

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <p className="text-xs font-black uppercase tracking-wider text-slate-500">{title}</p>
      {subtitle ? <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p> : null}
      {hasData ? (
        <>
          <div className="relative mx-auto mt-3 h-[210px] w-full max-w-[240px]">
            <Doughnut data={chartData} options={options} />
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-black text-slate-950">{centerValue}</span>
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{centerLabel}</span>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
            {legendItems.map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="truncate font-semibold text-slate-700">{item.label}</span>
                </span>
                <span className="shrink-0 font-black text-slate-900">{fmt(item.value)}</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="flex flex-1 items-center justify-center py-12 text-sm text-slate-500">
          No breakdown records available yet.
        </div>
      )}
    </div>
  );
}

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
    const validEnrolled = validPopRows.reduce((s, r) => s + Number(r.enrollment || 0), 0);
    const totalGap = validPopRows.reduce((s, r) => s + Math.max(0, Number(r.children_0_5 || 0) - Number(r.enrollment || 0)), 0);
    const avgCoverage = totalPop > 0 ? Math.min(100, (validEnrolled / totalPop) * 100) : 0;

    // ─── OBJECTIVE 2a: Child Population & Enrollment ──────────────────────────
    if (viewMode === 'population') {
      const ranked = [...validPopRows].sort((a, b) => Number(b.children_0_5 || 0) - Number(a.children_0_5 || 0));
      const top10 = ranked.slice(0, 10);
      const topPopBrgy = ranked[0];
      const byCoverage = [...validPopRows]
        .filter((r) => Number(r.children_0_5 || 0) > 0)
        .map((r) => ({ ...r, cov: Math.min(100, (Number(r.enrollment || 0) / Number(r.children_0_5 || 1)) * 100) }))
        .sort((a, b) => b.cov - a.cov);
      const bestCov = byCoverage[0];
      const unvalidatedCount = barangayRows.length - validPopRows.length;

      const insights = [
        {
          badge: 'Citywide Coverage',
          tone: avgCoverage >= 65 ? 'success' : avgCoverage >= 40 ? 'warning' : 'danger',
          title: `${avgCoverage.toFixed(1)}% of validated children aged 3–4 are recorded in public CDCs`,
          detail: `${fmt(validEnrolled)} enrolled out of ${fmt(totalPop)} validated children aged 3–4 (${fmt(totalGap)} not recorded in public CDCs; some may attend private preschools).`,
        },
        topPopBrgy ? {
          badge: 'Highest Demand Area',
          tone: 'info',
          title: `${topPopBrgy.barangay} has the largest 3–4 child population (${fmt(topPopBrgy.children_0_5)})`,
          detail: `${fmt(topPopBrgy.enrollment)} enrolled (${topPopBrgy.children_0_5 > 0 ? Math.min(100, (topPopBrgy.enrollment / topPopBrgy.children_0_5) * 100).toFixed(1) : '0.0'}% coverage). Prioritize enrollment drives and slot monitoring in high-population barangays.`,
        } : null,
        unvalidatedCount > 0 ? {
          badge: 'Data Completeness',
          tone: 'warning',
          title: `${unvalidatedCount} barangay(s) still need validated CHO 3–4 population data`,
          detail: 'Request updated CHO submissions for unvalidated barangays so citywide coverage rates reflect all 33 barangays.',
        } : bestCov ? {
          badge: 'Top Coverage Model',
          tone: 'success',
          title: `${bestCov.barangay} leads enrollment coverage at ${bestCov.cov.toFixed(1)}%`,
          detail: `${fmt(bestCov.enrollment)} of ${fmt(bestCov.children_0_5)} eligible children enrolled. Use its outreach practices as a city benchmark.`,
        } : null,
      ].filter(Boolean);

      return {
        kpis: [
          { label: 'Validated Barangays', value: validPopRows.length, sub: `of ${barangayRows.length} total barangays`, tone: 'text-[#0f4b94]' },
          { label: 'Children Aged 3–4', value: fmt(totalPop), sub: 'Current population basis', tone: 'text-slate-900' },
          { label: 'Recorded CDC Enrollment', value: fmt(totalEnrolled), sub: 'Enrolled across public CDCs', tone: 'text-emerald-700' },
          { label: 'Citywide Coverage Rate', value: `${avgCoverage.toFixed(1)}%`, sub: `${fmt(totalGap)} not recorded in CDC`, tone: avgCoverage >= 65 ? 'text-emerald-700' : 'text-amber-700' },
        ],
        insights,
        primaryType: 'bar',
        primaryTitle: 'Top 10 Barangays: Child Population (3–4) vs. Recorded CDC Enrollment',
        primarySubtitle: 'Click any barangay bar to zoom directly to it on the map.',
        primaryData: {
          labels: top10.map((r) => r.barangay),
          datasets: [
            { label: 'Children Aged 3–4', data: top10.map((r) => Number(r.children_0_5 || 0)), backgroundColor: 'rgba(15, 75, 148, 0.85)', borderRadius: 6 },
            { label: 'Recorded Enrollment', data: top10.map((r) => Number(r.enrollment || 0)), backgroundColor: 'rgba(16, 185, 129, 0.88)', borderRadius: 6 },
          ],
        },
        primaryClickKeys: top10.map((r) => ({ type: 'barangay', key: r.key })),
        companionType: 'doughnut',
        companionTitle: 'Citywide Enrollment Coverage Share',
        companionSubtitle: 'Share of validated children aged 3–4 recorded in public CDCs.',
        companionCenterValue: `${avgCoverage.toFixed(1)}%`,
        companionCenterLabel: 'Enrolled',
        companionData: {
          labels: ['Recorded in Public CDC', 'Not Recorded in Public CDC'],
          datasets: [{
            data: [validEnrolled, totalGap],
            backgroundColor: ['#10b981', '#cbd5e1'],
            borderWidth: 2,
            borderColor: '#ffffff',
          }],
        },
        companionLegend: [
          { label: 'Recorded in CDC', value: validEnrolled, color: '#10b981' },
          { label: 'Not Recorded', value: totalGap, color: '#94a3b8' },
        ],
        listTitle: 'All Barangays by Enrollment Coverage',
        rows: ranked.map((r) => {
          const pop = Number(r.children_0_5 || 0);
          const enr = Number(r.enrollment || 0);
          const cov = pop > 0 ? Math.min(100, (enr / pop) * 100) : 0;
          return {
            id: r.key, type: 'barangay', key: r.key, name: r.barangay,
            sub: `${fmt(enr)} enrolled of ${fmt(pop)} children (ages 3–4)`,
            metric: `${cov.toFixed(1)}%`, pct: cov,
            barColor: cov >= 65 ? 'bg-emerald-500' : cov >= 30 ? 'bg-amber-500' : 'bg-rose-500',
            badge: cov >= 65 ? 'Higher Coverage' : cov >= 30 ? 'Watchlist' : 'Low Coverage',
            badgeClass: cov >= 65 ? 'bg-emerald-100 text-emerald-800' : cov >= 30 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800',
          };
        }),
      };
    }

    // ─── OBJECTIVE 2b: Underserved Barangays (4-Quadrant Priority Scatter + Gap Bar) ──
    if (viewMode === 'demand') {
      const noCdcRows = validPopRows.filter((r) => Number(r.children_0_5 || 0) > 0 && centerCount(r) === 0);
      const capShortRows = validPopRows.filter((r) => centerCount(r) > 0 && Number(r.children_0_5 || 0) > Number(r.effective_capacity || 0));

      const ranked = [...validPopRows]
        .map((r) => {
          const pop = Number(r.children_0_5 || 0);
          const enr = Number(r.enrollment || 0);
          const cov = pop > 0 ? Number(Math.min(100, (enr / pop) * 100).toFixed(1)) : 0;
          return { ...r, pop, enr, cov, gap: Math.max(0, pop - enr), noCdc: centerCount(r) === 0 };
        })
        .sort((a, b) => b.gap - a.gap);

      const pops = ranked.map((r) => r.pop).filter((v) => v > 0).sort((a, b) => a - b);
      const xMid = pops.length ? pops[Math.floor(pops.length / 2)] : 50;
      const urgentQuadrant = ranked.filter((r) => r.pop >= xMid && r.cov < 65);
      const snpQuadrant = ranked.filter((r) => r.pop > 0 && r.pop < xMid && r.cov < 65);
      const scatterPoints = ranked
        .filter((r) => r.pop > 0)
        .map((r) => ({
          x: r.pop,
          y: r.cov,
          barangay: r.barangay,
          key: r.key,
          gap: r.gap,
          noCdc: r.noCdc,
          color: r.noCdc ? '#be123c' : r.pop >= xMid && r.cov < 65 ? '#dc2626' : r.cov < 65 ? '#d97706' : '#0f766e',
        }));
      const highlightOutliers = urgentQuadrant.slice(0, 4).map((r) => ({ x: r.pop, y: r.cov, barangay: r.barangay }));
      const top10 = ranked.slice(0, 10);

      const insights = [
        {
          badge: 'Urgent Expansion Targets',
          tone: urgentQuadrant.length ? 'danger' : 'success',
          title: urgentQuadrant.length
            ? `${urgentQuadrant.length} high-population barangay(s) have low coverage (<65%)`
            : 'No high-population barangays fall in the critical low-coverage quadrant',
          detail: urgentQuadrant.length
            ? `Top priorities: ${urgentQuadrant.slice(0, 3).map((r) => `${r.barangay} (${fmt(r.gap)} gap)`).join(', ')}. Consider new CDC sites or added AM/PM sessions here.`
            : 'All high-population barangays currently achieve at least 65% recorded coverage.',
        },
        {
          badge: 'Missing CDC Infrastructure',
          tone: noCdcRows.length ? 'danger' : 'success',
          title: noCdcRows.length
            ? `${noCdcRows.length} barangay(s) have eligible 3–4 children but ZERO registered CDC`
            : 'Every barangay with validated 3–4 population has at least one registered CDC',
          detail: noCdcRows.length
            ? `Affects ${fmt(noCdcRows.reduce((s, r) => s + Number(r.children_0_5 || 0), 0))} children (${noCdcRows.slice(0, 3).map((r) => r.barangay).join(', ')}). Coordinate with Barangay LGUs to register a CDC or start SNP.`
            : 'Focus investments on expanding existing capacities and outreach drives.',
        },
        {
          badge: 'SNP / Outreach Candidates',
          tone: snpQuadrant.length ? 'warning' : 'info',
          title: `${snpQuadrant.length} smaller-population barangay(s) have low coverage (<65%)`,
          detail: snpQuadrant.length
            ? `Bottom-left quadrant barangays (e.g., ${snpQuadrant.slice(0, 3).map((r) => r.barangay).join(', ')}) have smaller cohorts — Supervised Neighborhood Play (SNP) or parent outreach is more cost-effective than building a new center.`
            : 'No small-population barangays currently flagged for SNP outreach.',
        },
      ];

      return {
        kpis: [
          { label: 'Total Unrecorded (3–4)', value: fmt(totalGap), sub: 'Children not in CDC enrollment', tone: 'text-rose-700' },
          { label: 'Urgent Quadrant Targets', value: urgentQuadrant.length, sub: 'High pop + <65% coverage', tone: 'text-rose-700' },
          { label: 'No Registered CDC', value: noCdcRows.length, sub: 'Barangays with 3–4 pop & 0 CDC', tone: 'text-red-700' },
          { label: 'Capacity Shortage Areas', value: capShortRows.length, sub: 'Eligible pop exceeds CDC slots', tone: 'text-amber-700' },
        ],
        insights,
        primaryType: 'scatter',
        primaryTitle: '4-Quadrant Barangay Priority Matrix (Demand Size vs. Coverage %)',
        primarySubtitle: `Horizontal divider = 65% coverage benchmark · Vertical divider = median barangay population (${fmt(xMid)} children). Click any dot to locate on map.`,
        primaryData: {
          datasets: [{
            label: 'Barangays',
            data: scatterPoints,
            backgroundColor: scatterPoints.map((p) => p.color),
            borderColor: '#ffffff',
            borderWidth: 1.5,
            pointRadius: scatterPoints.map((p) => (p.noCdc ? 8 : 6.5)),
            pointHoverRadius: 9,
          }],
        },
        scatterMeta: { xMid, yMid: 65, highlightOutliers, points: scatterPoints },
        companionType: 'bar',
        companionTitle: 'Top 10 Most Underserved Barangays (Unrecorded Children 3–4)',
        companionSubtitle: 'Red = No CDC / Critical · Amber = Low Coverage / Capacity Shortage.',
        companionData: {
          labels: top10.map((r) => r.barangay),
          datasets: [{
            label: 'Unrecorded Children (3–4)',
            data: top10.map((r) => r.gap),
            backgroundColor: top10.map((r) => (r.noCdc ? '#be123c' : r.pop >= xMid && r.cov < 65 ? '#e11d48' : '#d97706')),
            borderRadius: 6,
          }],
        },
        companionClickKeys: top10.map((r) => ({ type: 'barangay', key: r.key })),
        listTitle: 'Priority Underserved Barangays Breakdown',
        rows: ranked.map((r) => {
          const capShort = !r.noCdc && r.pop > Number(r.effective_capacity || 0);
          const cause = r.noCdc ? 'No CDC in Barangay' : capShort ? 'Capacity Shortage' : r.cov < 65 ? 'Low Enrollment Coverage' : 'No Shortage Flagged';
          return {
            id: r.key, type: 'barangay', key: r.key, name: r.barangay,
            sub: `${fmt(r.gap)} unrecorded · ${centerCount(r)} CDC(s) · ${fmt(r.effective_capacity || 0)} slots`,
            metric: `${fmt(r.gap)} gap`, pct: Math.min(100, Number(r.need_score || 0)),
            barColor: r.noCdc || r.cov < 65 ? 'bg-rose-500' : capShort ? 'bg-amber-500' : 'bg-emerald-500',
            badge: cause,
            badgeClass: r.noCdc ? 'bg-rose-100 text-rose-800' : capShort || r.cov < 65 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800',
          };
        }),
      };
    }

    // ─── OBJECTIVE 2c: Overpopulated Centers (Synced 100% with mapObjectives.js!) ──
    if (viewMode === 'utilization') {
      const enrichedWithStatus = enrichedCdcs.map((c) => {
        const st = capacityStatus(c);
        const cap = Number(c.effective_capacity || 0);
        const enr = Number(c.enrollment || 0);
        const util = cap > 0 ? Number(((enr / cap) * 100).toFixed(1)) : 0;
        const overflow = cap > 0 ? Math.max(0, enr - cap) : 0;
        return { ...c, capStatus: st, cap, enr, util, overflow };
      });
      const ranked = [...enrichedWithStatus].sort((a, b) => b.util - a.util);
      const overRows = ranked.filter((c) => c.capStatus === 'service_gap');
      const nearRows = ranked.filter((c) => c.capStatus === 'near_capacity');
      const stableRows = ranked.filter((c) => c.capStatus === 'stable');
      const noDataRows = ranked.filter((c) => c.capStatus === 'no_data');
      const totalOverflow = overRows.reduce((s, c) => s + c.overflow, 0);
      const extraSessions = Math.ceil(totalOverflow / 30);
      const validUtilRows = ranked.filter((c) => c.capStatus !== 'no_data');
      const avgUtil = validUtilRows.length ? validUtilRows.reduce((s, c) => s + c.util, 0) / validUtilRows.length : 0;
      const top10 = validUtilRows.slice(0, 10);
      const topOver = overRows[0];

      const insights = [
        {
          badge: 'Immediate Overload',
          tone: overRows.length ? 'danger' : 'success',
          title: overRows.length
            ? `${overRows.length} CDC(s) currently exceed 100% multi-session capacity`
            : 'No Child Development Centers currently exceed 100% capacity',
          detail: topOver
            ? `Highest load: ${topOver.name} (${topOver.barangay}) at ${topOver.util.toFixed(0)}% (${fmt(topOver.enr)} enrolled vs. ${fmt(topOver.cap)} slots — +${fmt(topOver.overflow)} over capacity).`
            : 'All recorded centers operate within their encoded session capacities.',
        },
        {
          badge: 'Session & Slot Action',
          tone: totalOverflow > 0 ? 'warning' : 'info',
          title: totalOverflow > 0
            ? `Need +${fmt(totalOverflow)} additional slot(s) (~${extraSessions} new 30-slot session${extraSessions === 1 ? '' : 's'})`
            : `Citywide average center load is ${avgUtil.toFixed(1)}%`,
          detail: totalOverflow > 0
            ? 'Adding an afternoon session (30 slots) at overloaded centers is the fastest intervention before constructing new rooms.'
            : 'Existing slot capacity comfortably absorbs current enrollment across recorded CDCs.',
        },
        {
          badge: 'Near-Capacity Watchlist',
          tone: nearRows.length ? 'warning' : 'neutral',
          title: `${nearRows.length} center(s) are at 85%–100% capacity`,
          detail: nearRows.length
            ? `Watchlist centers (${nearRows.slice(0, 3).map((c) => c.name.replace(/ Child Development Center$/i, '')).join(', ')}) are approaching full load and may overflow next enrollment cycle.`
            : 'No additional centers are currently in the 85%–100% warning band.',
        },
      ];

      return {
        kpis: [
          { label: 'Overpopulated (>100%)', value: overRows.length, sub: 'Exceeding effective capacity', tone: 'text-rose-700' },
          { label: 'Near Capacity (85–100%)', value: nearRows.length, sub: 'Approaching full load', tone: 'text-amber-700' },
          { label: 'Within Capacity (<85%)', value: stableRows.length, sub: 'Healthy slot availability', tone: 'text-emerald-700' },
          { label: 'Average Center Load', value: `${avgUtil.toFixed(1)}%`, sub: `Across ${validUtilRows.length} CDCs w/ capacity`, tone: 'text-[#0f4b94]' },
        ],
        insights,
        primaryType: 'bar',
        primaryTitle: 'Top 10 Highest-Load CDCs (% of Effective Capacity)',
        primarySubtitle: 'Matches map thresholds exactly: Amber = 85–100% Near Capacity · Red = >100% Overpopulated.',
        primaryData: {
          labels: top10.map((c) => c.name.replace(/ Child Development Center$/i, '')),
          datasets: [{
            label: 'Utilization Load (%)',
            data: top10.map((c) => c.util),
            backgroundColor: top10.map((c) => (c.capStatus === 'service_gap' ? '#dc2626' : c.capStatus === 'near_capacity' ? '#d97706' : '#0f766e')),
            borderRadius: 6,
          }],
        },
        primaryClickKeys: top10.map((c) => ({ type: 'cdc', id: c.id, barangay: c.barangay })),
        primaryThresholds: [
          { value: 85, label: '85% Watchlist', color: '#d97706', bg: '#fffbeb', offsetY: 22 },
          { value: 100, label: '100% Full Capacity', color: '#dc2626', bg: '#fef2f2', offsetY: 2 },
        ],
        primarySuggestedMax: Math.max(115, ...top10.map((c) => c.util + 10)),
        primaryUnit: '%',
        companionType: 'doughnut',
        companionTitle: 'Citywide Capacity Status Breakdown',
        companionSubtitle: 'Exact match with map capacity legend.',
        companionCenterValue: enrichedCdcs.length,
        companionCenterLabel: 'Total CDCs',
        companionData: {
          labels: ['Overpopulated (>100%)', 'Near Capacity (85–100%)', 'Within Capacity (<85%)', 'No Capacity Data'],
          datasets: [{
            data: [overRows.length, nearRows.length, stableRows.length, noDataRows.length],
            backgroundColor: ['#dc2626', '#d97706', '#0f766e', '#94a3b8'],
            borderWidth: 2,
            borderColor: '#ffffff',
          }],
        },
        companionLegend: [
          { label: 'Over (>100%)', value: overRows.length, color: '#dc2626' },
          { label: 'Near (85–100%)', value: nearRows.length, color: '#d97706' },
          { label: 'Within (<85%)', value: stableRows.length, color: '#0f766e' },
          { label: 'No Data', value: noDataRows.length, color: '#94a3b8' },
        ],
        listTitle: 'Center Capacity Load Meter',
        rows: ranked.map((c) => {
          const rec = getRecognitionBadgeInfo(c);
          const isOver = c.capStatus === 'service_gap';
          const isNear = c.capStatus === 'near_capacity';
          const isMissing = c.capStatus === 'no_data';
          return {
            id: `cdc-${c.id}`, type: 'cdc', cdcId: c.id, barangay: c.barangay, name: c.name,
            sub: `${c.barangay} · ${fmt(c.enr)} / ${fmt(c.cap)} slots · ${rec.shortLabel}`,
            metric: isMissing ? 'No data' : `${c.util.toFixed(0)}%`, pct: isMissing ? 0 : Math.min(100, c.util),
            barColor: isMissing ? 'bg-slate-400' : isOver ? 'bg-rose-600' : isNear ? 'bg-amber-500' : 'bg-emerald-500',
            badge: isMissing ? 'No Capacity Data' : isOver ? 'Overpopulated' : isNear ? 'Near Capacity' : 'Within Capacity',
            badgeClass: isMissing ? 'bg-slate-100 text-slate-600' : isOver ? 'bg-rose-100 text-rose-800' : isNear ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800',
          };
        }),
      };
    }

    // ─── OBJECTIVE 2d: Teacher-to-Child Ratios (100% Synced w/ mapObjectives.js + Deep Staffing Insights) ──
    if (viewMode === 'ratio') {
      const rowsWithRatio = barangayRows
        .filter((r) => centerCount(r) > 0 || (r.centers?.length || 0) > 0)
        .map((r) => {
          const centers = r.centers || [];
          const teachers = centers.reduce((s, c) => s + Number(c.teacher_count || 0), 0);
          const enrolled = centers.reduce((s, c) => s + Number(c.enrollment || 0), 0);
          const complete = centers.length > 0 && centers.length === centerCount(r) && centers.every((c) => Number(c.teacher_count || 0) > 0);
          const ratio = complete && teachers > 0 ? Number((enrolled / teachers).toFixed(1)) : null;
          const additionalNeeded = complete && ratio !== null && ratio > 25 ? Math.max(0, Math.ceil(enrolled / 25) - teachers) : 0;
          const band = !complete || ratio === null ? 'missing' : ratio > 25 ? 'overloaded' : ratio > 10 ? 'watchlist' : 'optimal';
          return { ...r, teachers, enrolled, complete, ratio, additionalNeeded, band };
        })
        .sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1));

      const overloadedRows = rowsWithRatio.filter((r) => r.band === 'overloaded');
      const watchlistRows = rowsWithRatio.filter((r) => r.band === 'watchlist');
      const optimalRows = rowsWithRatio.filter((r) => r.band === 'optimal');
      const missingRows = rowsWithRatio.filter((r) => r.band === 'missing');
      const completeRows = rowsWithRatio.filter((r) => r.ratio !== null);

      const completeTeachers = completeRows.reduce((s, r) => s + r.teachers, 0);
      const completeEnrolled = completeRows.reduce((s, r) => s + r.enrolled, 0);
      const cityAvgRatio = completeTeachers > 0 ? Number((completeEnrolled / completeTeachers).toFixed(1)) : null;
      const totalExtraTeachersNeeded = overloadedRows.reduce((s, r) => s + r.additionalNeeded, 0);
      const worstRow = overloadedRows[0] || completeRows[0];
      const top10 = completeRows.slice(0, 10);

      const insights = [
        {
          badge: 'Citywide Staffing Health',
          tone: cityAvgRatio === null ? 'neutral' : cityAvgRatio > 25 ? 'danger' : cityAvgRatio > 10 ? 'info' : 'success',
          title: cityAvgRatio !== null
            ? `Citywide average is 1 : ${cityAvgRatio} across ${fmt(completeTeachers)} logged teachers`
            : 'Insufficient complete staffing records to compute citywide average ratio',
          detail: cityAvgRatio !== null
            ? `${fmt(completeEnrolled)} enrolled children across ${completeRows.length} barangay(s) with complete staffing logs. Note: aggregate ratio per teacher; multi-session centers (AM/PM) split daily classroom load.`
            : 'Update Form 6/7 teacher counts at each center to unlock accurate citywide staffing ratios.',
        },
        {
          badge: 'Immediate Staffing Action',
          tone: overloadedRows.length ? 'danger' : 'success',
          title: overloadedRows.length
            ? `Deploy +${fmt(totalExtraTeachersNeeded)} additional CDW(s) / Teacher Aide(s) to clear >1:25 overloads`
            : 'All barangays with complete staffing logs meet the ECCD 1:25 standard',
          detail: overloadedRows.length && worstRow
            ? `${overloadedRows.length} barangay(s) exceed 1:25 — highest is ${worstRow.barangay} at 1:${worstRow.ratio} (${fmt(worstRow.enrolled)} children, ${worstRow.teachers} teacher(s); needs +${worstRow.additionalNeeded} staff).`
            : 'Zero barangays currently exceed the 1:25 (with teacher aide) threshold.',
        },
        {
          badge: 'Solo-CDW Watchlist (>1:10–25)',
          tone: watchlistRows.length ? 'warning' : 'success',
          title: `${watchlistRows.length} barangay(s) sit in the >1:10 to 1:25 band`,
          detail: watchlistRows.length
            ? `Within the 1:25 with-aide standard, but above the 1:10 solo-CDW guideline. Verify that centers in ${watchlistRows.slice(0, 3).map((r) => r.barangay).join(', ')} have a teacher aide or split AM/PM sessions.`
            : 'All compliant barangays are comfortably within the 1:10 solo ratio.',
        },
        missingRows.length > 0 ? {
          badge: 'Staffing Audit Alert',
          tone: 'warning',
          title: `${missingRows.length} barangay(s) have missing or incomplete teacher logs`,
          detail: `Audit Form 6/7 staffing profiles in ${missingRows.slice(0, 3).map((r) => r.barangay).join(', ')} so ratios aren't understated or hidden.`,
        } : null,
      ].filter(Boolean);

      return {
        kpis: [
          { label: 'Citywide Avg Ratio', value: cityAvgRatio !== null ? `1 : ${cityAvgRatio}` : 'N/A', sub: `${fmt(completeTeachers)} logged teachers`, tone: cityAvgRatio > 25 ? 'text-rose-700' : 'text-[#0f4b94]' },
          { label: 'Optimal (≤1:10)', value: optimalRows.length, sub: 'Within solo CDW guideline', tone: 'text-emerald-700' },
          { label: 'Watchlist (>1:10–25)', value: watchlistRows.length, sub: 'Needs aide / AM-PM split', tone: 'text-amber-700' },
          { label: 'Overloaded (>1:25)', value: overloadedRows.length, sub: totalExtraTeachersNeeded ? `Need +${totalExtraTeachersNeeded} CDW/aide(s)` : 'Exceeds ECCD standard', tone: 'text-rose-700' },
        ],
        insights,
        primaryType: 'bar',
        primaryTitle: 'Top 10 Barangays by Children-per-Teacher Ratio (ECCD Thresholds: 10 & 25)',
        primarySubtitle: 'Synced 100% with map legend: Teal ≤10 · Amber >10–25 · Red >25. Click any bar to inspect on map.',
        primaryData: {
          labels: top10.map((r) => r.barangay),
          datasets: [{
            label: 'Children per Teacher',
            data: top10.map((r) => r.ratio),
            backgroundColor: top10.map((r) => (r.ratio > 25 ? '#dc2626' : r.ratio > 10 ? '#d97706' : '#0f766e')),
            borderRadius: 6,
          }],
        },
        primaryClickKeys: top10.map((r) => ({ type: 'barangay', key: r.key })),
        primaryThresholds: [
          { value: 10, label: 'Solo 1:10', color: '#d97706', bg: '#fffbeb', offsetY: 22 },
          { value: 25, label: 'ECCD 1:25 Limit', color: '#dc2626', bg: '#fef2f2', offsetY: 2 },
        ],
        primarySuggestedMax: Math.max(30, ...top10.map((r) => (r.ratio || 0) + 4)),
        primaryUnit: ' children/teacher',
        companionType: 'doughnut',
        companionTitle: 'Barangay Staffing Compliance Breakdown',
        companionSubtitle: 'Exact match with Teacher-to-Child Ratio map legend.',
        companionCenterValue: rowsWithRatio.length,
        companionCenterLabel: 'Barangays',
        companionData: {
          labels: ['Optimal (≤1:10)', 'Watchlist (>1:10–25)', 'Overloaded (>1:25)', 'Missing / Incomplete'],
          datasets: [{
            data: [optimalRows.length, watchlistRows.length, overloadedRows.length, missingRows.length],
            backgroundColor: ['#0f766e', '#d97706', '#dc2626', '#94a3b8'],
            borderWidth: 2,
            borderColor: '#ffffff',
          }],
        },
        companionLegend: [
          { label: 'Optimal (≤10)', value: optimalRows.length, color: '#0f766e' },
          { label: 'Watch (>10–25)', value: watchlistRows.length, color: '#d97706' },
          { label: 'Over (>25)', value: overloadedRows.length, color: '#dc2626' },
          { label: 'Incomplete', value: missingRows.length, color: '#94a3b8' },
        ],
        listTitle: 'Barangay Teacher-to-Child Staffing Scorecard',
        rows: rowsWithRatio.map((r) => ({
          id: r.key, type: 'barangay', key: r.key, name: r.barangay,
          sub: `${fmt(r.enrolled)} enrolled · ${r.teachers} teacher(s)${r.additionalNeeded ? ` · Need +${r.additionalNeeded} staff` : ''}`,
          metric: r.ratio !== null ? `1 : ${r.ratio}` : 'Incomplete',
          pct: r.ratio !== null ? Math.min(100, (r.ratio / 35) * 100) : 0,
          barColor: r.band === 'missing' ? 'bg-slate-400' : r.band === 'overloaded' ? 'bg-rose-600' : r.band === 'watchlist' ? 'bg-amber-500' : 'bg-emerald-500',
          badge: r.band === 'missing' ? 'Incomplete Log' : r.band === 'overloaded' ? 'Exceeds 1:25' : r.band === 'watchlist' ? '>1:10–25' : '≤1:10 Optimal',
          badgeClass: r.band === 'missing' ? 'bg-slate-100 text-slate-600' : r.band === 'overloaded' ? 'bg-rose-100 text-rose-800' : r.band === 'watchlist' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800',
        })),
      };
    }

    // ─── OBJECTIVE 2e: Geographic Distribution of CDCs ────────────────────────
    const byCenterCount = [...barangayRows].sort((a, b) => centerCount(b) - centerCount(a));
    const withCdc = barangayRows.filter((r) => centerCount(r) > 0);
    const withoutCdc = barangayRows.filter((r) => centerCount(r) === 0);
    const childrenWithoutCdc = withoutCdc.reduce((s, r) => s + Number(r.children_0_5 || 0), 0);
    const totalSlots = enrichedCdcs.reduce((s, c) => s + Number(c.effective_capacity || 0), 0);

    let lvl3 = 0; let lvl2 = 0; let lvl1 = 0; let pendingRec = 0;
    enrichedCdcs.forEach((c) => {
      const rec = getRecognitionBadgeInfo(c);
      if (rec.shortLabel === 'Level 3') lvl3 += 1;
      else if (rec.shortLabel === 'Level 2') lvl2 += 1;
      else if (rec.shortLabel === 'Level 1' || rec.shortLabel === 'Recognized') lvl1 += 1;
      else pendingRec += 1;
    });
    const recognizedTotal = lvl3 + lvl2 + lvl1;
    const recRate = enrichedCdcs.length > 0 ? ((recognizedTotal / enrichedCdcs.length) * 100).toFixed(1) : '0.0';
    const top12 = byCenterCount.slice(0, 12);

    const insights = [
      {
        badge: 'Geographic Equity',
        tone: withoutCdc.length ? 'warning' : 'success',
        title: `${withCdc.length} of ${barangayRows.length} barangays have a registered CDC (${withoutCdc.length} without)`,
        detail: withoutCdc.length
          ? `${fmt(childrenWithoutCdc)} validated children aged 3–4 reside in barangays without a local public CDC. Encourage Barangay LGUs to submit CDC registration requests.`
          : '100% of Lucena City barangays now host at least one registered Child Development Center.',
      },
      {
        badge: 'ECCD Recognition Quality',
        tone: pendingRec > 0 ? 'info' : 'success',
        title: `${recRate}% of mapped CDCs hold official ECCD Recognition (${recognizedTotal}/${enrichedCdcs.length})`,
        detail: `Level 3 (5-Yr): ${lvl3} · Level 2 (4-Yr): ${lvl2} · Level 1 (3-Yr): ${lvl1} · Pending Recognition: ${pendingRec}.`,
      },
      {
        badge: 'Citywide Slot Density',
        tone: 'neutral',
        title: `${fmt(totalSlots)} total effective slots across ${enrichedCdcs.length} CDCs`,
        detail: enrichedCdcs.length
          ? `Average of ${Math.round(totalSlots / enrichedCdcs.length)} slots per center. Highest concentration: ${top12[0]?.barangay || 'N/A'} (${centerCount(top12[0])} CDC(s)).`
          : 'No registered CDCs mapped yet.',
      },
    ];

    return {
      kpis: [
        { label: 'Total Registered CDCs', value: enrichedCdcs.length, sub: 'Mapped across Lucena City', tone: 'text-[#0f4b94]' },
        { label: 'Barangays With CDCs', value: withCdc.length, sub: `${withoutCdc.length} barangay(s) without CDC`, tone: 'text-emerald-700' },
        { label: 'ECCD Recognized CDCs', value: recognizedTotal, sub: `${pendingRec} pending recognition`, tone: 'text-blue-700' },
        { label: 'Total Citywide Slots', value: fmt(totalSlots), sub: 'Combined effective capacity', tone: 'text-slate-900' },
      ],
      insights,
      primaryType: 'bar',
      primaryTitle: 'Geographic Distribution: Registered CDCs per Barangay',
      primarySubtitle: 'Click any barangay bar to inspect its centers on the map.',
      primaryData: {
        labels: top12.map((r) => r.barangay),
        datasets: [{
          label: 'Registered CDCs',
          data: top12.map((r) => centerCount(r)),
          backgroundColor: top12.map((r) => (centerCount(r) > 0 ? '#0f4b94' : '#e2e8f0')),
          borderRadius: 6,
        }],
      },
      primaryClickKeys: top12.map((r) => ({ type: 'barangay', key: r.key })),
      companionType: 'doughnut',
      companionTitle: 'ECCD Recognition Level Breakdown',
      companionSubtitle: 'Validity tiers: Level 3 (5 yrs), Level 2 (4 yrs), Level 1 (3 yrs).',
      companionCenterValue: `${recRate}%`,
      companionCenterLabel: 'Recognized',
      companionData: {
        labels: ['Level 3 (5-Yr)', 'Level 2 (4-Yr)', 'Level 1 (3-Yr)', 'Pending Recognition'],
        datasets: [{
          data: [lvl3, lvl2, lvl1, pendingRec],
          backgroundColor: ['#059669', '#1d4ed8', '#0d9488', '#f59e0b'],
          borderWidth: 2,
          borderColor: '#ffffff',
        }],
      },
      companionLegend: [
        { label: 'Level 3 (5-Yr)', value: lvl3, color: '#059669' },
        { label: 'Level 2 (4-Yr)', value: lvl2, color: '#1d4ed8' },
        { label: 'Level 1 (3-Yr)', value: lvl1, color: '#0d9488' },
        { label: 'Pending', value: pendingRec, color: '#f59e0b' },
      ],
      listTitle: 'Registered CDC Directory & ECCD Recognition Status',
      rows: enrichedCdcs.map((c) => {
        const rec = getRecognitionBadgeInfo(c);
        const util = Number(c.utilization || 0);
        return {
          id: `dist-${c.id}`, type: 'cdc', cdcId: c.id, barangay: c.barangay, name: c.name,
          sub: `Barangay ${c.barangay} · ${fmt(c.enrollment)} / ${fmt(c.effective_capacity)} slots`,
          metric: rec.shortLabel, pct: Math.min(100, util),
          barColor: rec.dotColor === '#059669' ? 'bg-emerald-500' : rec.dotColor === '#1d4ed8' ? 'bg-blue-600' : rec.dotColor === '#0d9488' ? 'bg-teal-500' : 'bg-amber-500',
          badge: rec.label, badgeClass: rec.pillClass,
        };
      }),
    };
  }, [viewMode, barangayRows, enrichedCdcs]);

  const primaryBarOptions = useMemo(() => ({
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    onClick: (_, elements) => {
      if (!elements?.length) return;
      const target = computed.primaryClickKeys?.[elements[0].index];
      if (!target) return;
      if (target.type === 'cdc') onFocusCdc?.(target.id, target.barangay);
      else onSelectBarangay?.(target.key);
    },
    plugins: {
      legend: { position: 'top', labels: { boxWidth: 12, font: { size: 11, weight: 'bold' } } },
      tooltip: {
        callbacks: {
          label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.x}${computed.primaryUnit || ''}`,
        },
      },
    },
    scales: {
      x: {
        beginAtZero: true,
        suggestedMax: computed.primarySuggestedMax,
        grid: { color: 'rgba(148,163,184,0.18)' },
        ticks: { font: { size: 11 } },
      },
      y: { grid: { display: false }, ticks: { font: { size: 11, weight: 'bold' } } },
    },
  }), [computed.primaryClickKeys, computed.primarySuggestedMax, computed.primaryUnit, onSelectBarangay, onFocusCdc]);

  const companionBarOptions = useMemo(() => ({
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    onClick: (_, elements) => {
      if (!elements?.length) return;
      const target = computed.companionClickKeys?.[elements[0].index];
      if (!target) return;
      onSelectBarangay?.(target.key);
    },
    plugins: {
      legend: { display: false },
    },
    scales: {
      x: { beginAtZero: true, grid: { color: 'rgba(148,163,184,0.18)' }, ticks: { font: { size: 11 } } },
      y: { grid: { display: false }, ticks: { font: { size: 11, weight: 'bold' } } },
    },
  }), [computed.companionClickKeys, onSelectBarangay]);

  const scatterOptions = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    onClick: (_, elements) => {
      if (!elements?.length) return;
      const pt = computed.scatterMeta?.points?.[elements[0].index];
      if (pt?.key) onSelectBarangay?.(pt.key);
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => items[0]?.raw?.barangay || 'Barangay',
          label: (ctx) => {
            const raw = ctx.raw || {};
            return [
              `Eligible Children (3–4): ${fmt(raw.x)}`,
              `Recorded Coverage: ${raw.y}%`,
              `Unrecorded Gap: ${fmt(raw.gap)} children`,
              raw.noCdc ? 'Status: No registered CDC in barangay' : 'Click dot to zoom on map',
            ];
          },
        },
      },
    },
    scales: {
      x: {
        beginAtZero: true,
        title: { display: true, text: 'Eligible Children Aged 3–4 (Demand Size)', font: { size: 11, weight: 'bold' }, color: '#475569' },
        grid: { color: 'rgba(148,163,184,0.16)' },
      },
      y: {
        min: 0,
        max: 105,
        title: { display: true, text: 'Recorded Coverage (%)', font: { size: 11, weight: 'bold' }, color: '#475569' },
        ticks: { callback: (v) => `${v}%` },
        grid: { color: 'rgba(148,163,184,0.16)' },
      },
    },
  }), [computed.scatterMeta, onSelectBarangay]);

  const primaryBarPlugins = useMemo(
    () => (computed.primaryThresholds?.length ? [createVerticalThresholdPlugin(computed.primaryThresholds)] : []),
    [computed.primaryThresholds],
  );

  const scatterPlugins = useMemo(
    () => (computed.scatterMeta ? [createPriorityQuadrantPlugin(computed.scatterMeta.xMid, computed.scatterMeta.yMid, computed.scatterMeta.highlightOutliers)] : []),
    [computed.scatterMeta],
  );

  return (
    <section
      aria-label={`${meta.code} companion visualizations`}
      className="border-t border-slate-200 bg-slate-50/70 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="inline-flex rounded-full bg-[#0f4b94]/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#0f4b94]">
            {meta.code} · Synced Map Analytics &amp; Insights
          </span>
          <h4 className="mt-1 text-lg font-black text-slate-950">{meta.title}</h4>
          <p className="text-xs text-slate-600">{meta.subtitle}</p>
        </div>
        <span className="text-[11px] font-semibold text-slate-500">
          Click any chart bar, scatter dot, or list card to locate it on the map above
        </span>
      </div>

      {/* Row 1: 4 Objective-Specific KPIs */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {computed.kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{kpi.label}</p>
            <p className={`mt-1 text-2xl font-black ${kpi.tone}`}>{kpi.value}</p>
            <p className="mt-0.5 text-xs text-slate-500">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Row 2: Auto-Generated Decision Insights Strip */}
      {computed.insights?.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-[11px] font-black uppercase tracking-wider text-[#0f4b94]">
            Key Decision Insights &amp; Recommended Actions
          </p>
          <div className={`grid gap-3 ${computed.insights.length >= 4 ? 'md:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-3'}`}>
            {computed.insights.map((ins) => (
              <div key={ins.badge} className={`rounded-xl border p-3.5 shadow-xs ${INSIGHT_TONES[ins.tone] || INSIGHT_TONES.neutral}`}>
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${INSIGHT_BADGE_TONES[ins.tone] || INSIGHT_BADGE_TONES.neutral}`}>
                  {ins.badge}
                </span>
                <p className="mt-2 text-sm font-black leading-snug">{ins.title}</p>
                <p className="mt-1.5 text-xs leading-5 opacity-85">{ins.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Row 3: Two Synced Analytical Graphs Side-by-Side */}
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-black uppercase tracking-wider text-slate-500">{computed.primaryTitle}</p>
          {computed.primarySubtitle ? <p className="mt-0.5 text-[11px] text-slate-500">{computed.primarySubtitle}</p> : null}
          <div className="mt-3 h-[340px] w-full">
            {computed.primaryType === 'scatter' ? (
              computed.primaryData?.datasets?.[0]?.data?.length ? (
                <Scatter key={`scatter-${viewMode}`} data={computed.primaryData} options={scatterOptions} plugins={scatterPlugins} />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-500">
                  No validated population data available to plot priority quadrants yet.
                </div>
              )
            ) : computed.primaryData?.labels?.length ? (
              <Bar key={`bar-${viewMode}`} data={computed.primaryData} options={primaryBarOptions} plugins={primaryBarPlugins} />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                No validated records available for this layer yet.
              </div>
            )}
          </div>
        </div>

        {computed.companionType === 'doughnut' ? (
          <DoughnutWithSummary
            title={computed.companionTitle}
            subtitle={computed.companionSubtitle}
            chartData={computed.companionData}
            centerValue={computed.companionCenterValue}
            centerLabel={computed.companionCenterLabel}
            legendItems={computed.companionLegend}
          />
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-black uppercase tracking-wider text-slate-500">{computed.companionTitle}</p>
            {computed.companionSubtitle ? <p className="mt-0.5 text-[11px] text-slate-500">{computed.companionSubtitle}</p> : null}
            <div className="mt-3 h-[340px] w-full">
              {computed.companionData?.labels?.length ? (
                <Bar key={`comp-bar-${viewMode}`} data={computed.companionData} options={companionBarOptions} />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-500">
                  No gap records available yet.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Row 4: Full-Width Clickable Barangay / CDC Directory */}
      <div className="mt-4 flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <p className="text-xs font-black uppercase tracking-wider text-slate-500">{computed.listTitle}</p>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
            {computed.rows.length} items
          </span>
        </div>
        <div className="mt-3 grid max-h-[300px] gap-2 overflow-y-auto pr-1 md:grid-cols-2 xl:grid-cols-3">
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
            <p className="col-span-full py-8 text-center text-sm text-slate-500">No items to display.</p>
          )}
        </div>
      </div>
    </section>
  );
}
