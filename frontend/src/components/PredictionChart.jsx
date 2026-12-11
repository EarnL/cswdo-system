import React, { useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import {
  BarElement,
  Chart as ChartJS,
  CategoryScale,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import ChartInsightModal from './ChartInsightModal';
import { describeSelectedBar, trendFindings } from '../utils/chartInsights';

ChartJS.register(
  BarElement,
  CategoryScale,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip
);

const DEFAULT_COLORS = {
  border: 'rgb(37, 99, 235)',
  fill: 'rgba(37, 99, 235, 0.12)',
  fillStrong: 'rgba(37, 99, 235, 0.85)',
  point: 'rgb(37, 99, 235)',
};

const createGradient = (context, colors) => {
  const chart = context.chart;
  const { ctx, chartArea } = chart;

  if (!chartArea) {
    return colors.fill;
  }

  const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  gradient.addColorStop(0, colors.fill || 'rgba(37, 99, 235, 0.14)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  return gradient;
};

const normalizeDataset = (dataset, chartType, stacked) => {
  const colors = dataset.colors || DEFAULT_COLORS;
  const isBar = chartType === 'bar';
  const pointCount = Array.isArray(dataset.data) ? dataset.data.length : 0;

  return {
    label: dataset.label || 'Forecast',
    data: dataset.data || [],
    borderColor: colors.border,
    backgroundColor: isBar
      ? colors.fillStrong || colors.border
      : dataset.fill
        ? (context) => createGradient(context, colors)
        : 'transparent',
    borderRadius: isBar ? (stacked ? 4 : 8) : 0,
    borderSkipped: isBar && stacked ? false : false,
    maxBarThickness: isBar ? 54 : undefined,
    fill: isBar ? false : Boolean(dataset.fill),
    tension: dataset.tension ?? 0.25,
    borderWidth: isBar ? 0 : (dataset.borderWidth ?? 2.5),
    borderDash: !isBar && Array.isArray(dataset.borderDash) ? dataset.borderDash : undefined,
    pointRadius: !isBar
      ? (dataset.pointRadius ?? (dataset.highlightBaseline && pointCount
        ? dataset.data.map((_, idx) => (idx === 0 ? 5.5 : 3.5))
        : 3.5))
      : 0,
    pointHoverRadius: 6,
    pointBackgroundColor: !isBar
      ? (dataset.highlightBaseline && pointCount
        ? dataset.data.map((_, idx) => (idx === 0 ? colors.border : '#ffffff'))
        : (colors.point || colors.border))
      : colors.border,
    pointBorderColor: colors.border,
    pointBorderWidth: 2,
    spanGaps: true,
  };
};

const PredictionChart = ({
  labels = [],
  values = [],
  label = 'Forecast',
  colors = DEFAULT_COLORS,
  datasets,
  valueSuffix = '',
  premium = false,
  chartType = 'line',
  stacked = false,
  yAxisLabel = '',
  insight,
}) => {
  const [activeInsight, setActiveInsight] = useState(null);
  const resolvedDatasets = (datasets?.length ? datasets : [{ label, data: values, colors }])
    .map((dataset) => normalizeDataset(dataset, chartType, stacked));

  const chartData = {
    labels,
    datasets: resolvedDatasets,
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false,
    },
    onClick: (_event, elements) => {
      if (!insight) return;
      const element = elements?.[0];
      const index = element?.index ?? 0;
      const datasetIndex = element?.datasetIndex ?? 0;
      const selectedDataset = resolvedDatasets[datasetIndex] || resolvedDatasets[0];
      const selectedLabel = labels[index] || labels[0];
      const selectedValues = selectedDataset?.data || values;
      const selectedValue = selectedValues[index];
      if (selectedValue == null) {
        setActiveInsight({ ...insight, selectedLabel, selectedValue: 'Not recorded', findings: ['No supported value is available for this period.'] });
        return;
      }
      setActiveInsight({
        ...insight,
        selectedLabel,
        selectedValue: `${selectedDataset?.label || label}: ${selectedValue}${valueSuffix && valueSuffix !== ' PHP' ? valueSuffix : ''}`,
        itemInsight: insight.itemInsightFor
          ? insight.itemInsightFor({ label: selectedLabel, value: selectedValue, index, datasetLabel: selectedDataset?.label })
          : describeSelectedBar({
            label: selectedLabel,
            value: selectedValue,
            unit: valueSuffix && valueSuffix !== ' PHP' ? valueSuffix : '',
            threshold: Math.max(...selectedValues.map((value) => Number(value || 0))) || 0,
            highLabel: 'highest forecast',
            lowLabel: 'forecast',
            action: 'Use this point to see when planning pressure may appear and prepare support before that year.',
          }),
        findings: insight.findings || (selectedValues.some(value => value == null) ? ['Missing periods are excluded; a complete trend comparison is unavailable.'] : trendFindings(labels, selectedValues, valueSuffix && valueSuffix !== ' PHP' ? valueSuffix : '')),
      });
    },
    onHover: (event) => {
      if (event?.native?.target) {
        event.native.target.style.cursor = insight ? 'pointer' : 'default';
      }
    },
    plugins: {
      legend: {
        display: true,
        position: 'top',
        align: 'start',
        labels: {
          color: '#334155',
          boxWidth: 14,
          boxHeight: 10,
          usePointStyle: chartType !== 'bar',
          padding: 16,
          font: { size: 12, weight: '700' },
        },
      },
      tooltip: {
        displayColors: true,
        backgroundColor: 'rgba(15, 23, 42, 0.94)',
        titleColor: '#f8fafc',
        bodyColor: '#e2e8f0',
        padding: 12,
        cornerRadius: 10,
        callbacks: {
          label: (context) => {
            const val = context.parsed.y;
            if (val == null) return `${context.dataset.label}: Not recorded`;
            return `${context.dataset.label}: ${Number(val).toLocaleString()}${valueSuffix}`;
          },
        },
      },
    },
    scales: {
      x: {
        stacked,
        ticks: {
          color: '#475569',
          font: { size: 11, weight: '700' },
        },
        grid: { display: false },
        border: { color: '#e2e8f0' },
      },
      y: {
        stacked,
        beginAtZero: true,
        title: yAxisLabel
          ? {
            display: true,
            text: yAxisLabel,
            color: '#64748b',
            font: { size: 11, weight: '700' },
          }
          : { display: false },
        ticks: {
          color: '#475569',
          font: { size: 11, weight: '600' },
          callback: (value) => `${Number(value).toLocaleString()}${valueSuffix && valueSuffix !== ' PHP' ? valueSuffix : ''}`,
        },
        grid: {
          color: 'rgba(148, 163, 184, 0.2)',
        },
        border: { display: false },
      },
    },
  };
  const ChartComponent = chartType === 'bar' ? Bar : Line;

  return (
    <>
      <div className={premium ? 'h-72' : 'h-48'} title={insight ? 'Click any point or bar for an explanation.' : undefined}>
        <ChartComponent data={chartData} options={options} />
      </div>
      <ChartInsightModal insight={activeInsight} onClose={() => setActiveInsight(null)} />
    </>
  );
};

export default PredictionChart;
