import React, { useMemo } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { ECCD_DOMAIN_ORDER } from '../utils/eccdNorms';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler);

const STAGE_STYLES = {
  first: { label: '1st Assessment', borderColor: '#0f4b94', backgroundColor: 'rgba(15, 75, 148, 0.12)', pointBackgroundColor: '#0f4b94' },
  second: { label: '2nd Assessment', borderColor: '#0d9488', backgroundColor: 'rgba(13, 148, 136, 0.12)', pointBackgroundColor: '#0d9488' },
  third: { label: '3rd Assessment', borderColor: '#d97706', backgroundColor: 'rgba(217, 119, 6, 0.12)', pointBackgroundColor: '#d97706' },
  current: { label: 'Current Checklist (Live)', borderColor: '#0f4b94', backgroundColor: 'rgba(15, 75, 148, 0.15)', pointBackgroundColor: '#0f4b94' },
};

function extractScaledVector(scaledMap = {}) {
  return ECCD_DOMAIN_ORDER.map((domain) => {
    const val = scaledMap?.[domain.key];
    if (val === '' || val === null || val === undefined) return null;
    const numeric = Number(val);
    return Number.isFinite(numeric) ? numeric : null;
  });
}

export default function ECCDDomainProfileChart({
  series = [],
  title = '7-Domain Scaled Score Profile (Child\'s Record 2)',
  subtitle = 'Official ECCD Scaled Score scale (1–19). Scores 7–13 indicate Average Development; ≤6 warrants closer monitoring or referral.',
}) {
  const datasets = useMemo(() => {
    const activeSeries = (series || [])
      .map((entry) => {
        const values = extractScaledVector(entry.scaledScores);
        if (!values.some((v) => v !== null)) return null;
        const style = STAGE_STYLES[entry.stage] || STAGE_STYLES.current;
        return {
          label: entry.label || style.label,
          data: values,
          borderColor: style.borderColor,
          backgroundColor: style.backgroundColor,
          pointBackgroundColor: style.pointBackgroundColor,
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
          pointRadius: 5,
          pointHoverRadius: 7,
          borderWidth: 2.5,
          tension: 0.2,
          spanGaps: true,
        };
      })
      .filter(Boolean);

    // Add subtle reference dashed lines at Scaled Score 7 (lower average bound) and 13 (upper average bound)
    if (activeSeries.length) {
      activeSeries.push(
        {
          label: 'Average Range Min (7)',
          data: ECCD_DOMAIN_ORDER.map(() => 7),
          borderColor: 'rgba(16, 185, 129, 0.5)',
          borderDash: [5, 5],
          borderWidth: 1.25,
          pointRadius: 0,
          fill: false,
        },
        {
          label: 'Average Range Max (13)',
          data: ECCD_DOMAIN_ORDER.map(() => 13),
          borderColor: 'rgba(16, 185, 129, 0.5)',
          borderDash: [5, 5],
          borderWidth: 1.25,
          pointRadius: 0,
          fill: '-1',
          backgroundColor: 'rgba(16, 185, 129, 0.07)',
        },
      );
    }

    return activeSeries;
  }, [series]);

  const hasData = datasets.length > 0;

  const data = useMemo(
    () => ({
      labels: ECCD_DOMAIN_ORDER.map((d) => d.shortLabel),
      datasets,
    }),
    [datasets],
  );

  const options = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            usePointStyle: true,
            boxWidth: 10,
            font: { size: 11, weight: '600' },
            filter: (item) => !item.text.startsWith('Average Range'),
          },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              if (ctx.dataset.label.startsWith('Average Range')) return null;
              const val = ctx.parsed.y;
              if (val === null || val === undefined) return `${ctx.dataset.label}: Not scored`;
              const band = val <= 3 ? 'Significant delay' : val <= 6 ? 'Slight delay' : val <= 13 ? 'Average' : val <= 16 ? 'Slightly advanced' : 'Highly advanced';
              return `${ctx.dataset.label}: Scaled ${val} (${band})`;
            },
          },
        },
      },
      scales: {
        y: {
          min: 1,
          max: 19,
          ticks: {
            stepSize: 2,
            font: { size: 11, weight: '600' },
          },
          title: {
            display: true,
            text: 'Scaled Score (1–19)',
            font: { size: 11, weight: '700' },
          },
          grid: { color: 'rgba(148, 163, 184, 0.2)' },
        },
        x: {
          ticks: { font: { size: 11, weight: '600' } },
          grid: { display: false },
        },
      },
    }),
    [],
  );

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-[#0f4b94]">ECCD Developmental Profile Graph</p>
          <h3 className="mt-0.5 text-base font-black text-slate-900">{title}</h3>
          <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
        </div>
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
          Green Band = Average (7–13)
        </span>
      </div>
      {hasData ? (
        <div className="mt-4 h-64 w-full">
          <Line data={data} options={options} />
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs font-semibold text-slate-500">
          Answer checklist items across the 7 domains to plot the child&apos;s Scaled Score Profile Graph.
        </div>
      )}
    </div>
  );
}
