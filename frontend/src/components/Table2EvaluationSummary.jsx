import React from 'react';

const formatDate = (value) => {
  if (!value) return 'Not recorded';
  try {
    return new Date(value).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return value;
  }
};

export default function Table2EvaluationSummary({ request, computedAreaResults = null }) {
  if (!request) return null;

  const areas = computedAreaResults || request.area_results || [];
  const totalScore = Number(request.total_score || 0);
  const maxScore = Number(request.max_score || 210);
  const percentage = Number(request.percentage || 0);
  const passingPct = Number(request.passing_percentage || 75);
  const validityYears = Number(
    request.validity_years
      || (totalScore >= 201 ? 5 : totalScore >= 180 ? 4 : percentage >= passingPct ? 3 : 0),
  );
  const hasScores = areas.length > 0 || totalScore > 0;
  const allAreasPassed = areas.length > 0 && areas.every((area) => area.rating === 'Complied With Requirements');
  const isEligible = hasScores && percentage >= passingPct && (areas.length === 0 || allAreasPassed);

  const levelBadgeClass = totalScore >= 201 && isEligible
    ? 'bg-emerald-600 text-white'
    : totalScore >= 180 && isEligible
      ? 'bg-blue-700 text-white'
      : isEligible
        ? 'bg-teal-600 text-white'
        : 'bg-rose-600 text-white';

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-gradient-to-r from-[#0f4b94] via-[#1359ad] to-[#1a68c4] px-5 py-5 text-white">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-sky-200">
              ECCD Council Table 2 · Official Recognition Evaluation Summary
            </p>
            <h3 className="mt-1 text-xl font-black tracking-tight">
              {request.cdc_name || 'Child Development Center'}
            </h3>
            <p className="mt-1 text-xs text-sky-100">
              {request.barangay_name ? `${request.barangay_name} Barangay` : ''}
              {request.id ? ` · REQ-${String(request.id).padStart(4, '0')}` : ''}
              {request.certificate_number ? ` · Certificate No. ${request.certificate_number}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-3.5 py-1.5 text-xs font-black shadow-sm ${levelBadgeClass}`}>
              {request.eligibility_result || 'Pending Evaluation'}
            </span>
            {validityYears > 0 ? (
              <span className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold text-white backdrop-blur">
                Valid {validityYears} Years
              </span>
            ) : null}
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-white/10 px-4 py-3 backdrop-blur">
            <p className="text-[11px] font-bold uppercase tracking-wide text-sky-100">Total Points Earned</p>
            <p className="mt-1 text-2xl font-black">{totalScore} <span className="text-sm font-semibold text-sky-200">/ {maxScore}</span></p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3 backdrop-blur">
            <p className="text-[11px] font-bold uppercase tracking-wide text-sky-100">Overall Rating</p>
            <p className="mt-1 text-2xl font-black">{percentage.toFixed(1)}%</p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3 backdrop-blur">
            <p className="text-[11px] font-bold uppercase tracking-wide text-sky-100">Evaluated By</p>
            <p className="mt-1 truncate text-sm font-bold">{request.staff_evaluator_name || 'Pending Staff Review'}</p>
            <p className="text-[11px] text-sky-200">Admin: {request.admin_approver_name || 'Pending'}</p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3 backdrop-blur">
            <p className="text-[11px] font-bold uppercase tracking-wide text-sky-100">Validity Period</p>
            <p className="mt-1 text-sm font-bold">{request.grant_issued_on ? formatDate(request.grant_issued_on) : 'Pending'}</p>
            <p className="text-[11px] text-sky-200">
              {request.grant_expires_on ? `Until ${formatDate(request.grant_expires_on)}` : 'Issued upon approval'}
            </p>
          </div>
        </div>
      </div>

      <div className="p-5">
        {!areas.length ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-center text-sm text-slate-600">
            The 7-area Table 2 breakdown will appear here once CSWDO Staff completes the 210-indicator ECCD assessment.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-black uppercase tracking-wider text-slate-600">ECCD Assessment Area</th>
                  <th className="px-3 py-3 text-center text-xs font-black uppercase tracking-wider text-slate-600">Max</th>
                  <th className="px-3 py-3 text-center text-xs font-black uppercase tracking-wider text-slate-600">75% Min</th>
                  <th className="px-3 py-3 text-center text-xs font-black uppercase tracking-wider text-slate-600">Earned</th>
                  <th className="px-4 py-3 text-left text-xs font-black uppercase tracking-wider text-slate-600">Score</th>
                  <th className="px-4 py-3 text-right text-xs font-black uppercase tracking-wider text-slate-600">Compliance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {areas.map((area) => {
                  const passed = area.rating === 'Complied With Requirements';
                  const pct = Number(area.percentage || 0);
                  return (
                    <tr key={area.id} className="transition hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">{area.title}</td>
                      <td className="px-3 py-3 text-center font-semibold text-slate-600">{area.max_score}</td>
                      <td className="px-3 py-3 text-center font-semibold text-slate-500">{area.minimum_score}</td>
                      <td className="px-3 py-3 text-center font-black text-slate-950">{area.score}</td>
                      <td className="min-w-[140px] px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${passed ? 'bg-emerald-500' : 'bg-rose-500'}`}
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                          <span className="w-11 text-right text-xs font-bold text-slate-700">{pct.toFixed(1)}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-black ${
                            passed ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                          }`}
                        >
                          {passed ? 'CWR · Complied' : 'NCWR · Below 75%'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-50 font-bold">
                <tr>
                  <td className="px-4 py-3 text-slate-900">TOTAL (All 7 ECCD Areas)</td>
                  <td className="px-3 py-3 text-center text-slate-700">{maxScore}</td>
                  <td className="px-3 py-3 text-center text-slate-600">157</td>
                  <td className="px-3 py-3 text-center font-black text-[#0f4b94]">{totalScore}</td>
                  <td className="px-4 py-3 font-black text-[#0f4b94]">{percentage.toFixed(1)}%</td>
                  <td className="px-4 py-3 text-right">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-black ${isEligible ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                      {isEligible ? 'Eligible for Recognition' : 'Defer / Needs Compliance'}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">CSWDO Staff Evaluator Remarks</p>
            <p className="mt-1.5 text-sm leading-6 text-slate-700">
              {request.staff_remarks || 'No evaluator remarks recorded.'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">CSWDO Admin Decision Remarks</p>
            <p className="mt-1.5 text-sm leading-6 text-slate-700">
              {request.admin_remarks || 'No admin decision remarks recorded yet.'}
            </p>
          </div>
        </div>

        <p className="mt-3 text-[11px] text-slate-500">
          ECCD Council Standards (Sept 2015, Table 2): Level 1 Satisfactory (75–85%, 157–179 pts, 3 yrs) · Level 2 Very Satisfactory (86–95%, 180–200 pts, 4 yrs) · Level 3 Outstanding (96–100%, 201–210 pts, 5 yrs). Every area must reach at least 75%.
        </p>
      </div>
    </section>
  );
}
