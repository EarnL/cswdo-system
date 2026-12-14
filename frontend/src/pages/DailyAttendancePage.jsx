import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api';
import { LoadingState } from '../components/LoadingState';

const STATUS_META = {
  present: {
    label: 'Present',
    activeClass: 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-xs',
    badgeClass: 'bg-emerald-100 text-emerald-800',
  },
  absent: {
    label: 'Absent',
    activeClass: 'border-rose-500 bg-rose-50 text-rose-800 shadow-xs',
    badgeClass: 'bg-rose-100 text-rose-800',
  },
  excused: {
    label: 'Excused',
    activeClass: 'border-amber-500 bg-amber-50 text-amber-800 shadow-xs',
    badgeClass: 'bg-amber-100 text-amber-800',
  },
};

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function DailyAttendancePage() {
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [selectedCdcId, setSelectedCdcId] = useState('');
  const [data, setData] = useState(null);
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadAttendance = useCallback(async (dateVal, cdcIdVal) => {
    setLoading(true);
    setError('');
    try {
      const params = { date: dateVal };
      if (cdcIdVal) params.cdc_id = cdcIdVal;
      const res = await api.get('/attendance/', { params, cache: false });
      setData(res.data);
      setRows(res.data?.rows || []);
      if (!cdcIdVal && res.data?.cdc?.id) {
        setSelectedCdcId(String(res.data.cdc.id));
      }
      setDirty(false);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Unable to load daily class attendance.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAttendance(selectedDate, selectedCdcId);
  }, [selectedDate, selectedCdcId, loadAttendance]);

  const canEdit = Boolean(data?.can_edit);
  const isMonitor = !canEdit;

  const setRowStatus = (childId, status) => {
    if (!canEdit) return;
    setRows((prev) => prev.map((r) => (r.child_id === childId ? { ...r, status } : r)));
    setDirty(true);
    setNotice('');
  };

  const setRowRemarks = (childId, remarks) => {
    if (!canEdit) return;
    setRows((prev) => prev.map((r) => (r.child_id === childId ? { ...r, remarks } : r)));
    setDirty(true);
  };

  const markAllPresent = () => {
    if (!canEdit) return;
    setRows((prev) => prev.map((r) => ({ ...r, status: 'present' })));
    setDirty(true);
    setNotice('');
  };

  const handleSave = async () => {
    if (!canEdit || !rows.length) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await api.post('/attendance/bulk-save/', {
        date: selectedDate,
        entries: rows.map((r) => ({
          child_id: r.child_id,
          status: r.status,
          remarks: r.remarks || '',
        })),
      });
      setData(res.data);
      setRows(res.data?.rows || []);
      setDirty(false);
      setNotice(res.data?.message || `Daily attendance saved for ${selectedDate}.`);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Unable to save daily attendance.');
    } finally {
      setSaving(false);
    }
  };

  const liveCounts = useMemo(() => {
    const total = rows.length;
    const present = rows.filter((r) => r.status === 'present').length;
    const absent = rows.filter((r) => r.status === 'absent').length;
    const excused = rows.filter((r) => r.status === 'excused').length;
    const rate = total > 0 ? ((present / total) * 100).toFixed(1) : '0.0';
    return { total, present, absent, excused, rate };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => `${r.full_name} ${r.guardian_name || ''}`.toLowerCase().includes(q));
  }, [rows, search]);

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-[#0f4b94]">
              Child Monitoring · Objective 1b
            </p>
            <h1 className="mt-1 text-2xl font-black text-slate-950">Daily Class Attendance</h1>
            <p className="mt-1 text-sm text-slate-600">
              {canEdit
                ? 'Quick daily classroom roll call for enrolled children. All children default to Present — toggle any Absent or Excused and save.'
                : 'Read-only monitoring view of daily class attendance logs recorded by Child Development Workers.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {data?.cdcs?.length > 0 ? (
              <label className="flex flex-col text-xs font-bold text-slate-600">
                Center
                <select
                  value={selectedCdcId}
                  onChange={(e) => setSelectedCdcId(e.target.value)}
                  className="mt-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-[#0f4b94] focus:outline-none"
                >
                  {data.cdcs.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name} ({c.barangay})
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="flex flex-col text-xs font-bold text-slate-600">
              Class Date
              <input
                type="date"
                value={selectedDate}
                max={todayIso()}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="mt-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-[#0f4b94] focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* Center Info & Recent Logged Dates */}
        {data?.cdc ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-sky-50 px-2.5 py-1 font-black text-[#0f4b94]">
                {data.cdc.name}
              </span>
              <span className="font-semibold text-slate-500">Barangay {data.cdc.barangay}</span>
              <span className={`rounded-full px-2.5 py-0.5 font-black ${data?.summary?.is_saved_for_date ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                {data?.summary?.is_saved_for_date ? 'Saved for this date' : 'Not yet saved for this date'}
              </span>
            </div>
            {data?.recent_dates?.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-slate-500">Recent logs:</span>
                {data.recent_dates.slice(0, 5).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedDate(d)}
                    className={`rounded-lg border px-2 py-0.5 font-bold transition ${
                      d === selectedDate
                        ? 'border-[#0f4b94] bg-[#0f4b94] text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-[#0f4b94]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">
          {notice}
        </div>
      ) : null}

      {/* KPI Summary Cards */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Enrolled Children</p>
          <p className="mt-1 text-2xl font-black text-slate-950">{liveCounts.total}</p>
          <p className="text-xs text-slate-500">Active roster for {selectedDate}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
          <p className="text-xs font-black uppercase tracking-wide text-emerald-700">Present</p>
          <p className="mt-1 text-2xl font-black text-emerald-800">{liveCounts.present}</p>
          <p className="text-xs text-emerald-700">{liveCounts.rate}% daily attendance rate</p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 shadow-xs">
          <p className="text-xs font-black uppercase tracking-wide text-rose-700">Absent</p>
          <p className="mt-1 text-2xl font-black text-rose-800">{liveCounts.absent}</p>
          <p className="text-xs text-rose-700">Follow up with parent/guardian</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
          <p className="text-xs font-black uppercase tracking-wide text-amber-700">Excused</p>
          <p className="mt-1 text-2xl font-black text-amber-800">{liveCounts.excused}</p>
          <p className="text-xs text-amber-700">With notice / medical reason</p>
        </div>
      </section>

      {/* Attendance Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search child name or guardian..."
            className="w-full max-w-sm rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0f4b94] focus:outline-none"
          />
          {canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={markAllPresent}
                disabled={saving || !rows.length}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Mark All Present
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !rows.length}
                className="rounded-xl bg-[#0f4b94] px-4 py-2 text-xs font-black text-white shadow-xs hover:bg-[#0b3b76] disabled:opacity-50"
              >
                {saving ? 'Saving...' : dirty || !data?.summary?.is_saved_for_date ? 'Save Daily Attendance' : 'Saved ✓'}
              </button>
            </div>
          ) : (
            <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-600">
              View-Only Monitoring (CDW edits attendance)
            </span>
          )}
        </div>

        {loading ? (
          <LoadingState title="Loading class roster..." message="Fetching enrolled children and attendance history." />
        ) : filteredRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
            No enrolled children found for this center.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[720px] w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Child Name</th>
                  <th className="w-20 px-3 py-2.5">Age</th>
                  <th className="w-36 px-3 py-2.5">Overall Rate</th>
                  <th className="w-72 px-3 py-2.5 text-center">Attendance Status</th>
                  <th className="w-56 px-3 py-2.5">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => (
                  <tr key={row.child_id} className="hover:bg-slate-50/60">
                    <td className="px-3 py-3">
                      <p className="font-bold text-slate-900">{row.full_name}</p>
                      {row.guardian_name ? (
                        <p className="text-xs text-slate-500">Guardian: {row.guardian_name}</p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 font-semibold text-slate-600">{row.age ?? '—'} yrs</td>
                    <td className="px-3 py-3">
                      {row.attendance_rate != null ? (
                        <div>
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-black ${
                            row.attendance_rate >= 85 ? 'bg-emerald-100 text-emerald-800'
                              : row.attendance_rate >= 70 ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                          }`}>
                            {row.attendance_rate}%
                          </span>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {row.present_days}/{row.total_days} days
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">No logs yet</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {isMonitor ? (
                        <div className="flex justify-center">
                          <span className={`rounded-full px-3 py-1 text-xs font-black ${STATUS_META[row.status]?.badgeClass || 'bg-slate-100 text-slate-700'}`}>
                            {STATUS_META[row.status]?.label || row.status}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-1.5">
                          {['present', 'absent', 'excused'].map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setRowStatus(row.child_id, st)}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-black transition ${
                                row.status === st
                                  ? STATUS_META[st].activeClass
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {STATUS_META[st].label}
                            </button>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {isMonitor ? (
                        <span className="text-xs text-slate-600">{row.remarks || '—'}</span>
                      ) : (
                        <input
                          type="text"
                          value={row.remarks || ''}
                          onChange={(e) => setRowRemarks(row.child_id, e.target.value)}
                          placeholder="Optional note (e.g., fever, family trip)"
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0f4b94] focus:outline-none"
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
