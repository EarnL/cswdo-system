import React from 'react';
import { Link } from 'react-router-dom';
import Charts from '../components/Charts';

function AnalyticsPage() {
  const role = localStorage.getItem('role') || 'admin';
  const basePath = role === 'staff' ? '/staff' : '/admin';

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <section className="lgu-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:px-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#0f4b94]">CSWDO Lucena City · Analytics</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Center Performance</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">
              Monitor citywide CDC performance scores, enrollment utilization, and individual center rankings.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`${basePath}/service-gap-analytics`} className="lgu-button-primary">
              Open Service Gaps
            </Link>
            <Link to={`${basePath}/national-benchmark`} className="lgu-button-secondary">
              National Standards
            </Link>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex flex-col gap-1.5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[#0f4b94]">At a Glance</p>
            <h2 className="mt-0.5 text-xl font-bold text-slate-950">CDC Performance and Capacity</h2>
          </div>
          <p className="text-xs font-medium text-slate-500">
            Click any KPI card or chart bar to see the meaning and suggested next action.
          </p>
        </div>
        <Charts />
      </section>
    </div>
  );
}

export default AnalyticsPage;
