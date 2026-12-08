import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import api from '../api';
import RoleLayout from '../components/RoleLayout';
import { LoadingState } from '../components/LoadingState';
import { toast } from '../components/ToastProvider';

const statusBadgeClasses = {
  draft: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
  active: 'bg-blue-50 text-blue-800 ring-1 ring-blue-200',
  completed: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  scheduled: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
  submitted: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200',
  under_review: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  verified: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  returned: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  rescheduled: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  cancelled: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
};

const nutritionBadgeClasses = {
  normal: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  underweight: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  severely_underweight: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  overweight: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  unknown: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
};

const formatLabel = (val) => String(val || 'Not recorded').replaceAll('_', ' ').replace(/\b\w/g, (m) => m.toUpperCase());

const formatDate = (val) => {
  if (!val) return 'Not recorded';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });
};

const computeBmi = (heightCm, weightKg) => {
  const h = Number(heightCm);
  const w = Number(weightKg);
  if (!h || !w || h <= 0 || w <= 0) return null;
  const hm = h / 100;
  return (w / (hm * hm)).toFixed(1);
};

function DetailField({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 whitespace-pre-wrap text-sm font-medium text-slate-900">{value || 'Not recorded'}</p>
    </div>
  );
}

function MetricCard({ label, value, sub, accent = 'blue' }) {
  const accents = {
    blue: 'border-l-[#0f4b94] text-[#0f4b94]',
    emerald: 'border-l-emerald-600 text-emerald-700',
    amber: 'border-l-amber-500 text-amber-700',
    slate: 'border-l-slate-400 text-slate-800',
  };
  return (
    <div className={`lgu-card rounded-xl border border-slate-200 border-l-4 bg-white px-4 py-3.5 shadow-sm ${accents[accent]}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums">{value || '—'}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export default function RegularProgramDetailPage() {
  const { programSection, recordId } = useParams();
  const activeRole = localStorage.getItem('role') || 'staff';
  const isCdw = activeRole === 'cdw';
  const isStaffOrAdmin = ['admin', 'staff'].includes(activeRole);
  const basePath = `/${activeRole}/regular-programs`;

  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [formState, setFormState] = useState({});

  const endpoint = programSection === 'health'
    ? `/child-health-records/${recordId}/`
    : programSection === 'seminars'
      ? `/parent-seminars/${recordId}/`
      : null;

  const loadRecord = useCallback(async () => {
    if (!endpoint) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get(endpoint);
      setRecord(data);
    } catch (err) {
      console.error('Failed to load regular program detail:', err);
      setError(err?.response?.data?.detail || err?.response?.data?.error || 'Could not load this record.');
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    loadRecord();
  }, [loadRecord]);

  if (programSection === 'feeding') {
    return <Navigate to={`${basePath}/feeding?view=tracker&program=${recordId}`} replace />;
  }

  if (!endpoint) {
    return <Navigate to={basePath} replace />;
  }

  const startEdit = () => {
    if (!record || !isCdw) return;
    if (programSection === 'health') {
      setFormState({
        screening_date: record.screening_date || '',
        checkup_type: record.checkup_type || 'general',
        conducted_by: record.conducted_by || 'barangay_health_worker',
        conducted_by_name: record.conducted_by_name || '',
        height: record.height ?? '',
        weight: record.weight ?? '',
        nutritional_status: record.nutritional_status || 'unknown',
        immunization_status: record.immunization_status || 'unknown',
        health_findings: record.health_findings || '',
        symptoms_observed: record.symptoms_observed || '',
        medicine_given: record.medicine_given || '',
        advice_given: record.advice_given || '',
        vision_screening_result: record.vision_screening_result || '',
        hearing_screening_result: record.hearing_screening_result || '',
        oral_health_result: record.oral_health_result || '',
        allergies: record.allergies || '',
        dietary_restrictions: record.dietary_restrictions || '',
        medical_notes: record.medical_notes || '',
        needs_referral: Boolean(record.needs_referral),
        referral_reason: record.referral_reason || '',
        referred_to: record.referred_to || '',
        follow_up_needed: Boolean(record.follow_up_needed),
        follow_up_date: record.follow_up_date || '',
        follow_up_instruction: record.follow_up_instruction || '',
      });
    } else {
      setFormState({
        seminar_title: record.seminar_title || '',
        date_conducted: record.date_conducted || '',
        time_conducted: record.time_conducted || '',
        venue: record.venue || '',
        facilitator: record.facilitator || '',
        participants_count: record.participants_count ?? 0,
        status: record.status || 'scheduled',
        topics: record.topics || '',
        materials: record.materials || '',
        remarks: record.remarks || '',
      });
    }
    setEditing(true);
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    if (!isCdw || saving) return;
    setSaving(true);
    try {
      const payload = { ...formState };
      if (programSection === 'health') {
        if (payload.height === '') payload.height = null;
        if (payload.weight === '') payload.weight = null;
        if (payload.follow_up_date === '') payload.follow_up_date = null;
      } else {
        if (payload.time_conducted === '') payload.time_conducted = null;
        payload.participants_count = Number(payload.participants_count || 0);
      }
      const { data } = await api.patch(endpoint, payload);
      setRecord(data);
      setEditing(false);
      toast.success(programSection === 'health' ? 'Health checkup updated.' : 'Parent seminar updated.');
    } catch (err) {
      toast.error(err?.response?.data?.error || err?.response?.data?.detail || 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleHealthReview = async (action) => {
    if (!isStaffOrAdmin || reviewing || !record) return;
    const remarks = action === 'return_for_revision'
      ? window.prompt('Enter remarks for the CDW (what needs correction):', record.review_remarks || '')
      : window.prompt('Optional verification remarks:', record.review_remarks || '');
    if (remarks === null) return;
    setReviewing(true);
    try {
      const { data } = await api.post(`/child-health-records/${record.id}/${action}/`, { review_remarks: remarks });
      setRecord(data);
      toast.success(action === 'verify' ? 'Health checkup verified.' : 'Returned to CDW for revision.');
    } catch (err) {
      toast.error(err?.response?.data?.error || err?.response?.data?.detail || 'Review action failed.');
    } finally {
      setReviewing(false);
    }
  };

  const backHref = `${basePath}/${programSection}`;
  const backLabel = programSection === 'health' ? 'Back to Health Checkups' : 'Back to Parent Seminars';
  const bmi = programSection === 'health' && record ? computeBmi(record.height, record.weight) : null;

  const content = (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to={backHref} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0f4b94] hover:underline">
          &larr; {backLabel}
        </Link>
        {!isCdw && (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
            Monitoring View · Managed by CDW
          </span>
        )}
      </div>

      {loading ? (
        <LoadingState title="Loading record details..." message="Retrieving full program information." />
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-700 shadow-sm">
          <p className="font-semibold">Record unavailable</p>
          <p className="mt-1 text-sm">{error}</p>
        </div>
      ) : !record ? null : programSection === 'health' ? (
        <>
          {/* Health Checkup Header */}
          <section className="lgu-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">Health Checkup Record</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeClasses[record.status] || statusBadgeClasses.submitted}`}>
                    {record.status_label || formatLabel(record.status)}
                  </span>
                </div>
                <h1 className="mt-1.5 text-2xl font-bold text-slate-900 sm:text-3xl">
                  {record.child_name || 'Child Health Screening'}
                </h1>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span><strong className="text-slate-800">{record.cdc_name}</strong>{record.barangay_name ? ` (${record.barangay_name})` : ''}</span>
                  <span>Checkup: <strong className="text-slate-800">{record.checkup_type_label || formatLabel(record.checkup_type)}</strong></span>
                  <span>Date: <strong className="text-slate-800">{formatDate(record.screening_date)}</strong></span>
                  {record.student_id && <span>ID: <strong className="text-slate-800">{record.student_id}</strong></span>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                {isCdw && record.child && (
                  <Link
                    to={`/cdw/students/${record.child}`}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Child Profile
                  </Link>
                )}
                {isCdw && !editing && (
                  <button
                    type="button"
                    onClick={startEdit}
                    className="rounded-lg bg-[#0f4b94] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-900"
                  >
                    Edit Checkup
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Print
                </button>
              </div>
            </div>
          </section>

          {editing && isCdw ? (
            <form onSubmit={saveEdit} className="lgu-card space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-lg font-bold text-slate-900">Edit Health Checkup</h2>
                <button type="button" onClick={() => setEditing(false)} className="text-xs font-semibold text-slate-500 hover:text-slate-800">Cancel</button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-xs font-semibold text-slate-700">
                  Screening Date
                  <input type="date" required value={formState.screening_date} onChange={(e) => setFormState({ ...formState, screening_date: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Checkup Type
                  <select value={formState.checkup_type} onChange={(e) => setFormState({ ...formState, checkup_type: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="general">General health check-up</option>
                    <option value="dental">Dental check-up</option>
                    <option value="vision">Eye / Vision check-up</option>
                    <option value="hearing">Hearing check-up</option>
                    <option value="nutrition">Nutrition check-up</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Nutritional Status
                  <select value={formState.nutritional_status} onChange={(e) => setFormState({ ...formState, nutritional_status: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="normal">Normal</option>
                    <option value="underweight">Underweight</option>
                    <option value="severely_underweight">Severely Underweight</option>
                    <option value="overweight">Overweight</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Height (cm)
                  <input type="number" step="0.1" value={formState.height} onChange={(e) => setFormState({ ...formState, height: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Weight (kg)
                  <input type="number" step="0.1" value={formState.weight} onChange={(e) => setFormState({ ...formState, weight: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Conducted By (Name)
                  <input type="text" value={formState.conducted_by_name} onChange={(e) => setFormState({ ...formState, conducted_by_name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  Health Findings
                  <textarea rows="3" value={formState.health_findings} onChange={(e) => setFormState({ ...formState, health_findings: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Symptoms Observed
                  <textarea rows="3" value={formState.symptoms_observed} onChange={(e) => setFormState({ ...formState, symptoms_observed: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Medicine / Vitamins Given
                  <textarea rows="2" value={formState.medicine_given} onChange={(e) => setFormState({ ...formState, medicine_given: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Advice Given
                  <textarea rows="2" value={formState.advice_given} onChange={(e) => setFormState({ ...formState, advice_given: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
              </div>
              <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <input type="checkbox" checked={formState.needs_referral} onChange={(e) => setFormState({ ...formState, needs_referral: e.target.checked })} />
                    Needs Referral
                  </label>
                  {formState.needs_referral && (
                    <input type="text" placeholder="Referral reason" value={formState.referral_reason} onChange={(e) => setFormState({ ...formState, referral_reason: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                  )}
                </div>
                <div className="space-y-2">
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <input type="checkbox" checked={formState.follow_up_needed} onChange={(e) => setFormState({ ...formState, follow_up_needed: e.target.checked })} />
                    Follow-Up Needed
                  </label>
                  {formState.follow_up_needed && (
                    <div className="space-y-2">
                      <input type="date" value={formState.follow_up_date} onChange={(e) => setFormState({ ...formState, follow_up_date: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                      <input type="text" placeholder="Follow-up instructions" value={formState.follow_up_instruction} onChange={(e) => setFormState({ ...formState, follow_up_instruction: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2.5">
                <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-[#0f4b94] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving ? 'Saving...' : 'Save Changes'}</button>
              </div>
            </form>
          ) : (
            <>
              {/* Growth & Nutrition KPI Strip */}
              <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <MetricCard label="Height" value={record.height ? `${record.height} cm` : '—'} sub="Recorded stature" accent="blue" />
                <MetricCard label="Weight" value={record.weight ? `${record.weight} kg` : '—'} sub="Recorded weight" accent="blue" />
                <MetricCard label="Computed BMI" value={bmi || '—'} sub={bmi ? 'kg/m²' : 'Requires height & weight'} accent="slate" />
                <div className="lgu-card rounded-xl border border-slate-200 border-l-4 border-l-emerald-600 bg-white px-4 py-3.5 shadow-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Nutritional Status</p>
                  <span className={`mt-2 inline-block rounded-full px-3 py-1 text-xs font-semibold ${nutritionBadgeClasses[record.nutritional_status] || nutritionBadgeClasses.unknown}`}>
                    {record.nutritional_status_label || formatLabel(record.nutritional_status)}
                  </span>
                </div>
              </section>

              {/* 2-Column Detailed Clinical Information */}
              <section className="grid gap-5 lg:grid-cols-[1.4fr_0.9fr]">
                <div className="lgu-card space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <h2 className="text-base font-bold text-slate-900">Clinical Assessment & Screening</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <DetailField label="Conducted By" value={`${record.conducted_by_label || formatLabel(record.conducted_by)}${record.conducted_by_name ? ` — ${record.conducted_by_name}` : ''}`} />
                    <DetailField label="Immunization Status" value={formatLabel(record.immunization_status)} />
                    <DetailField label="Child Age / Sex" value={`${record.child_age != null ? `${record.child_age} yrs` : '—'} · ${formatLabel(record.child_sex)}`} />
                    <DetailField label="Parent / Guardian" value={record.guardian_name || 'Not recorded'} />
                  </div>
                  <DetailField label="Health Findings" value={record.health_findings} />
                  <DetailField label="Symptoms Observed" value={record.symptoms_observed} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <DetailField label="Medicine / Vitamins Given" value={record.medicine_given} />
                    <DetailField label="Advice Given" value={record.advice_given} />
                  </div>
                  {(record.vision_screening_result || record.hearing_screening_result || record.oral_health_result) && (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <DetailField label="Vision Screening" value={record.vision_screening_result} />
                      <DetailField label="Hearing Screening" value={record.hearing_screening_result} />
                      <DetailField label="Oral / Dental Health" value={record.oral_health_result} />
                    </div>
                  )}
                  {(record.allergies || record.dietary_restrictions || record.medical_notes) && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {record.allergies && <DetailField label="Allergies" value={record.allergies} />}
                      {record.dietary_restrictions && <DetailField label="Dietary Restrictions" value={record.dietary_restrictions} />}
                      {record.medical_notes && <div className="sm:col-span-2"><DetailField label="Medical Notes" value={record.medical_notes} /></div>}
                    </div>
                  )}
                </div>

                <div className="space-y-5">
                  {/* Referral & Follow-Up */}
                  <div className="lgu-card space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="text-base font-bold text-slate-900">Referral & Follow-Up</h2>
                    <div className={`rounded-xl border p-4 ${record.needs_referral ? 'border-amber-200 bg-amber-50/70' : 'border-slate-100 bg-slate-50'}`}>
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-600">External Referral</p>
                      {record.needs_referral ? (
                        <div className="mt-2 space-y-1 text-sm text-amber-950">
                          <p><strong>Referred To:</strong> {record.referred_to_label || formatLabel(record.referred_to)}</p>
                          <p><strong>Reason:</strong> {record.referral_reason || 'Not specified'}</p>
                        </div>
                      ) : (
                        <p className="mt-1 text-sm text-slate-600">No external medical referral required.</p>
                      )}
                    </div>

                    <div className={`rounded-xl border p-4 ${record.follow_up_needed ? 'border-sky-200 bg-sky-50/70' : 'border-slate-100 bg-slate-50'}`}>
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Scheduled Follow-Up</p>
                      {record.follow_up_needed ? (
                        <div className="mt-2 space-y-1 text-sm text-sky-950">
                          <p><strong>Target Date:</strong> {formatDate(record.follow_up_date)}</p>
                          <p><strong>Instructions:</strong> {record.follow_up_instruction || 'Not specified'}</p>
                        </div>
                      ) : (
                        <p className="mt-1 text-sm text-slate-600">No follow-up visit scheduled.</p>
                      )}
                    </div>
                  </div>

                  {/* Audit & Staff Verification */}
                  <div className="lgu-card space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="text-base font-bold text-slate-900">Record & Verification Trail</h2>
                    <dl className="space-y-2 text-xs text-slate-600">
                      <div className="flex justify-between"><dt>Recorded by</dt><dd className="font-semibold text-slate-800">{record.recorded_by_name || 'CDW'}</dd></div>
                      <div className="flex justify-between"><dt>Recorded on</dt><dd className="font-semibold text-slate-800">{formatDate(record.created_at)}</dd></div>
                      <div className="flex justify-between"><dt>Verified by</dt><dd className="font-semibold text-slate-800">{record.verified_by_name || 'Pending'}</dd></div>
                      {record.verified_on && <div className="flex justify-between"><dt>Verified on</dt><dd className="font-semibold text-slate-800">{formatDate(record.verified_on)}</dd></div>}
                    </dl>
                    {record.review_remarks && (
                      <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                        <strong className="block text-slate-800">Review Remarks</strong>
                        <p className="mt-1">{record.review_remarks}</p>
                      </div>
                    )}
                    {activeRole === 'staff' && record.status !== 'verified' && (
                      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 print:hidden">
                        <button
                          type="button"
                          disabled={reviewing}
                          onClick={() => handleHealthReview('verify')}
                          className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Verify Checkup
                        </button>
                        <button
                          type="button"
                          disabled={reviewing}
                          onClick={() => handleHealthReview('return_for_revision')}
                          className="rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-50 disabled:opacity-50"
                        >
                          Return for Revision
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </>
          )}
        </>
      ) : (
        /* Parent Seminar Full Detail Page */
        <>
          <section className="lgu-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Parent Effectiveness Seminar</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeClasses[record.status] || statusBadgeClasses.scheduled}`}>
                    {record.status_label || formatLabel(record.status)}
                  </span>
                </div>
                <h1 className="mt-1.5 text-2xl font-bold text-slate-900 sm:text-3xl">{record.seminar_title}</h1>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span><strong className="text-slate-800">{record.cdc_name}</strong>{record.barangay_name ? ` (${record.barangay_name})` : ''}</span>
                  <span>Date: <strong className="text-slate-800">{formatDate(record.date_conducted)}</strong>{record.time_conducted ? ` · ${record.time_conducted}` : ''}</span>
                  {record.venue && <span>Venue: <strong className="text-slate-800">{record.venue}</strong></span>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                {isCdw && !editing && (
                  <button
                    type="button"
                    onClick={startEdit}
                    className="rounded-lg bg-[#0f4b94] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-900"
                  >
                    Edit Seminar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Print
                </button>
              </div>
            </div>
          </section>

          {editing && isCdw ? (
            <form onSubmit={saveEdit} className="lgu-card space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-lg font-bold text-slate-900">Edit Parent Seminar</h2>
                <button type="button" onClick={() => setEditing(false)} className="text-xs font-semibold text-slate-500 hover:text-slate-800">Cancel</button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Seminar Title
                  <input type="text" required value={formState.seminar_title} onChange={(e) => setFormState({ ...formState, seminar_title: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Status
                  <select value={formState.status} onChange={(e) => setFormState({ ...formState, status: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="scheduled">Scheduled</option>
                    <option value="completed">Completed</option>
                    <option value="rescheduled">Rescheduled</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Date Conducted
                  <input type="date" required value={formState.date_conducted} onChange={(e) => setFormState({ ...formState, date_conducted: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Time
                  <input type="time" value={formState.time_conducted || ''} onChange={(e) => setFormState({ ...formState, time_conducted: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Participants
                  <input type="number" min="0" value={formState.participants_count} onChange={(e) => setFormState({ ...formState, participants_count: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Venue
                  <input type="text" value={formState.venue} onChange={(e) => setFormState({ ...formState, venue: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Facilitator / Resource Speaker
                  <input type="text" value={formState.facilitator} onChange={(e) => setFormState({ ...formState, facilitator: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  Topics Covered
                  <textarea rows="3" value={formState.topics} onChange={(e) => setFormState({ ...formState, topics: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Materials Distributed / Used
                  <textarea rows="3" value={formState.materials} onChange={(e) => setFormState({ ...formState, materials: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Key Outcomes & Remarks
                  <textarea rows="3" value={formState.remarks} onChange={(e) => setFormState({ ...formState, remarks: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
              </div>
              <div className="flex justify-end gap-2.5">
                <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-[#0f4b94] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving ? 'Saving...' : 'Save Changes'}</button>
              </div>
            </form>
          ) : (
            <>
              <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <MetricCard label="Participants" value={Number(record.participants_count || 0).toLocaleString()} sub="Parents / guardians" accent="blue" />
                <MetricCard label="Facilitator" value={record.facilitator || 'Not recorded'} sub="Resource speaker" accent="slate" />
                <MetricCard label="Date Conducted" value={formatDate(record.date_conducted)} sub={record.time_conducted || 'Time not set'} accent="emerald" />
                <MetricCard label="Venue" value={record.venue || 'Not recorded'} sub={record.barangay_name || 'Lucena City'} accent="amber" />
              </section>

              <section className="grid gap-5 lg:grid-cols-[1.4fr_0.9fr]">
                <div className="lgu-card space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <h2 className="text-base font-bold text-slate-900">Session Overview & Outcomes</h2>
                  <DetailField label="Topics Covered" value={record.topics} />
                  <DetailField label="Key Outcomes & Remarks" value={record.remarks} />
                </div>

                <div className="lgu-card space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <h2 className="text-base font-bold text-slate-900">Materials & Audit Info</h2>
                  <DetailField label="Materials Used / Distributed" value={record.materials} />
                  <dl className="space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    <div className="flex justify-between"><dt>Child Development Center</dt><dd className="font-semibold text-slate-800">{record.cdc_name || '—'}</dd></div>
                    <div className="flex justify-between"><dt>Recorded by</dt><dd className="font-semibold text-slate-800">{record.recorded_by_name || 'CDW'}</dd></div>
                    <div className="flex justify-between"><dt>Created on</dt><dd className="font-semibold text-slate-800">{formatDate(record.created_at)}</dd></div>
                    <div className="flex justify-between"><dt>Last updated</dt><dd className="font-semibold text-slate-800">{formatDate(record.updated_at)}</dd></div>
                  </dl>
                </div>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );

  return activeRole === 'admin' ? content : <RoleLayout role={activeRole}>{content}</RoleLayout>;
}
