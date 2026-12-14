import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../api';
import LucenaLocationPickerMap from '../components/LucenaLocationPickerMap';

const inputClass = 'mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-[#0f4b94] focus:outline-none focus:ring-2 focus:ring-[#0f4b94]/20';

const DEFAULT_FORM = {
  cdc_name: '',
  cdc_type: 'public',
  public_subtype: 'barangay',
  private_subtype: '',
  address: '',
  establishment_date: '',
  programs_offered: ['prek1', 'prek2'],
  barangay_captain_name: '',
  proposed_cdw_name: '',
  proposed_cdw_email: '',
  contact_person: '',
  contact_number: '',
  email: '',
  operating_days: 'Monday – Friday',
  operating_hours: '8:00 AM – 12:00 PM',
  building_type: 'barangay',
  total_area: '48',
  max_capacity: '30',
  capacity_per_session: '30',
  sessions_per_day: '1',
  has_water_supply: true,
  has_sanitation: true,
  has_electricity: true,
  latitude: '13.9372',
  longitude: '121.6172',
  barangay_remarks: '',
};

export default function BarangayCDCRegistrationPage() {
  const { regId } = useParams();
  const navigate = useNavigate();
  const isEditing = Boolean(regId);
  const barangayName = localStorage.getItem('selected_barangay_name') || 'Assigned Barangay';

  const [step, setStep] = useState(1);
  const [templates, setTemplates] = useState(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [elements, setElements] = useState({});
  const [files, setFiles] = useState({
    endorsement_file: null,
    facility_photo: null,
    additional_document: null,
  });
  const [existingFiles, setExistingFiles] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pinConfirmed, setPinConfirmed] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    async function init() {
      setLoading(true);
      try {
        const tplRes = await api.get('/cdc-registrations/templates/');
        if (!alive) return;
        setTemplates(tplRes.data);

        if (regId) {
          const regRes = await api.get(`/cdc-registrations/${regId}/`, { cache: false });
          if (!alive) return;
          const r = regRes.data;
          setForm({
            cdc_name: r.cdc_name || '',
            cdc_type: r.cdc_type || 'public',
            public_subtype: r.public_subtype || 'barangay',
            private_subtype: r.private_subtype || '',
            address: r.address || '',
            establishment_date: r.establishment_date || '',
            programs_offered: Array.isArray(r.programs_offered) ? r.programs_offered : [],
            barangay_captain_name: r.barangay_captain_name || '',
            proposed_cdw_name: r.proposed_cdw_name || '',
            proposed_cdw_email: r.proposed_cdw_email || '',
            contact_person: r.contact_person || '',
            contact_number: r.contact_number || '',
            email: r.email || '',
            operating_days: r.operating_days || 'Monday – Friday',
            operating_hours: r.operating_hours || '8:00 AM – 12:00 PM',
            building_type: r.building_type || 'barangay',
            total_area: r.total_area ? String(r.total_area) : '',
            max_capacity: String(r.max_capacity || 30),
            capacity_per_session: String(r.capacity_per_session || 30),
            sessions_per_day: String(r.sessions_per_day || 1),
            has_water_supply: Boolean(r.has_water_supply),
            has_sanitation: Boolean(r.has_sanitation),
            has_electricity: Boolean(r.has_electricity),
            latitude: String(r.latitude ?? 13.9372),
            longitude: String(r.longitude ?? 121.6172),
            barangay_remarks: r.barangay_remarks || '',
          });
          setElements(r.essential_elements || {});
          setExistingFiles({
            endorsement_file: r.endorsement_filename,
            facility_photo: r.facility_photo_filename,
            additional_document: r.additional_document_filename,
          });
        }
      } catch {
        if (alive) setError('Unable to load registration form templates.');
      } finally {
        if (alive) setLoading(false);
      }
    }
    init();
    return () => { alive = false; };
  }, [regId]);

  const activeChecklist = form.cdc_type === 'public'
    ? (templates?.public_essential_elements || [])
    : (templates?.private_permit_elements || []);

  const answeredCount = activeChecklist.filter((item) => ['yes', 'no'].includes(elements[item.id]?.answer)).length;

  const toggleProgram = (key) => {
    setForm((prev) => ({
      ...prev,
      programs_offered: prev.programs_offered.includes(key)
        ? prev.programs_offered.filter((item) => item !== key)
        : [...prev.programs_offered, key],
    }));
  };

  const setElementAnswer = (id, answer) => {
    setElements((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || {}), answer },
    }));
  };

  const setElementRemarks = (id, remarks) => {
    setElements((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || {}), remarks },
    }));
  };

  const validateStep1 = () => {
    if (!form.cdc_name.trim()) return 'Enter the official name of the Child Development Center.';
    if (!form.address.trim()) return 'Enter the complete street/purok address of the Center.';
    if (!form.barangay_captain_name.trim()) return 'Enter the name of the Barangay Captain or Authorized Official.';
    if (!form.programs_offered.length) return 'Select at least one Early Childhood Program offered.';
    if (!form.latitude || !form.longitude) return 'Pin the exact CDC building location on the map.';
    if (!isEditing && !pinConfirmed) return 'Please confirm on the map that the pin marks the exact CDC facility building.';
    return '';
  };

  const handleNext = () => {
    setError('');
    if (step === 1) {
      const msg = validateStep1();
      if (msg) { setError(msg); return; }
      setStep(2);
    } else if (step === 2) {
      if (answeredCount < activeChecklist.length) {
        setError(`Please answer all ${activeChecklist.length} checklist items (${answeredCount}/${activeChecklist.length} answered).`);
        return;
      }
      setStep(3);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    const msg = validateStep1();
    if (msg) { setError(msg); setStep(1); return; }
    if (!isEditing && !files.endorsement_file) {
      setError(form.cdc_type === 'public'
        ? 'Upload the Barangay Resolution / Endorsement document (PDF, JPG, or PNG).'
        : 'Upload the SEC Registration / Endorsement document (PDF, JPG, or PNG).');
      return;
    }

    setSaving(true);
    try {
      const payload = new FormData();
      Object.entries(form).forEach(([key, val]) => {
        if (key === 'programs_offered') {
          payload.append(key, JSON.stringify(val));
        } else if (typeof val === 'boolean') {
          payload.append(key, val ? 'true' : 'false');
        } else if (val !== '' && val !== null && val !== undefined) {
          payload.append(key, String(val));
        }
      });
      payload.append('essential_elements', JSON.stringify(elements));
      if (files.endorsement_file) payload.append('endorsement_file', files.endorsement_file);
      if (files.facility_photo) payload.append('facility_photo', files.facility_photo);
      if (files.additional_document) payload.append('additional_document', files.additional_document);

      if (isEditing) {
        await api.patch(`/cdc-registrations/${regId}/`, payload);
        await api.post(`/cdc-registrations/${regId}/resubmit/`, { barangay_remarks: form.barangay_remarks });
      } else {
        await api.post('/cdc-registrations/', payload);
      }
      navigate('/barangay/registrations', { replace: true });
    } catch (err) {
      const data = err.response?.data;
      if (data && typeof data === 'object') {
        setError(Object.entries(data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(' ') : v}`).join(' '));
      } else {
        setError('Unable to submit CDC registration. Please review your fields and try again.');
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-sm text-slate-600">Loading ECCD Registration Wizard...</div>;
  }

  const groupedElements = activeChecklist.reduce((acc, item) => {
    acc[item.group] = acc[item.group] || [];
    acc[item.group].push(item);
    return acc;
  }, {});

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0f4b94]">
            ECCD Council Guidelines · Appendix A &amp; {form.cdc_type === 'public' ? 'Appendix B' : 'Appendix C'}
          </p>
          <h1 className="mt-1 text-2xl font-black text-slate-950 sm:text-3xl">
            {isEditing ? 'Edit & Resubmit CDC Registration' : 'Register a Child Development Center'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Submitting for <span className="font-bold text-slate-900">Barangay {barangayName}</span> · Forwarded directly to CSWDO for verification &amp; approval.
          </p>
        </div>
        <Link to="/barangay/registrations" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
          ← Back to My Registrations
        </Link>
      </div>

      {/* Modern 3-Step Stepper */}
      <nav aria-label="Registration steps" className="grid gap-3 sm:grid-cols-3">
        {[
          { num: 1, title: 'Appendix A · Center Info', desc: 'Profile, programs & contact' },
          { num: 2, title: form.cdc_type === 'public' ? 'Appendix B · Essential Elements' : 'Appendix C · Safety Checklist', desc: `${answeredCount}/${activeChecklist.length} answered` },
          { num: 3, title: 'Proofs & Submit', desc: 'Upload documents & review' },
        ].map((item) => {
          const active = step === item.num;
          const completed = step > item.num;
          return (
            <button
              key={item.num}
              type="button"
              onClick={() => item.num <= step && setStep(item.num)}
              className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition ${
                active
                  ? 'border-[#0f4b94] bg-[#0f4b94] text-white shadow-md'
                  : completed
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-black ${
                  active ? 'bg-white text-[#0f4b94]' : completed ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {completed ? '✓' : item.num}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-black">{item.title}</p>
                <p className={`truncate text-xs ${active ? 'text-sky-100' : 'text-slate-500'}`}>{item.desc}</p>
              </div>
            </button>
          );
        })}
      </nav>

      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {step === 1 ? (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-black text-slate-900">Step 1: Appendix A — Official CDC Registration Form</h2>
              <p className="mt-1 text-xs text-slate-500">
                Public CDCs are registered by the Barangay Captain and do not require a Private Permit to Operate (ECCD Sec. 1.3 &amp; 2.1).
              </p>
            </div>

            {/* Center Type Selector */}
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { key: 'public', title: 'Public CDC (LGU / Barangay)', desc: 'Registered by Barangay Captain · Uses Appendix B Essential Elements' },
                { key: 'private', title: 'Private CDC / Learning Center', desc: 'Church, NGO, or Community-based · Uses Appendix C Permit Checklist' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, cdc_type: opt.key }))}
                  className={`rounded-xl border p-4 text-left transition ${
                    form.cdc_type === opt.key
                      ? 'border-[#0f4b94] bg-sky-50 ring-2 ring-[#0f4b94]/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <p className="text-sm font-black text-slate-900">{opt.title}</p>
                  <p className="mt-1 text-xs text-slate-600">{opt.desc}</p>
                </button>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Name of Child Development Center *</span>
                <input
                  type="text"
                  required
                  value={form.cdc_name}
                  onChange={(e) => setForm({ ...form, cdc_name: e.target.value })}
                  placeholder="e.g., Barangay Cotta Purok 5 Child Development Center"
                  className={inputClass}
                />
              </label>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  {form.cdc_type === 'public' ? 'Public Center Classification' : 'Private Center Classification'}
                </span>
                {form.cdc_type === 'public' ? (
                  <select value={form.public_subtype} onChange={(e) => setForm({ ...form, public_subtype: e.target.value })} className={inputClass}>
                    <option value="barangay">City / Municipal / Barangay Initiated</option>
                    <option value="workplace">Office / Workplace Initiated (NGA / GOCC)</option>
                  </select>
                ) : (
                  <select value={form.private_subtype} onChange={(e) => setForm({ ...form, private_subtype: e.target.value })} className={inputClass}>
                    <option value="community">Community-Based</option>
                    <option value="church">Church-Based</option>
                    <option value="ngo">NGO / Foundation Initiated</option>
                  </select>
                )}
              </label>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Date Established</span>
                <input
                  type="date"
                  value={form.establishment_date}
                  onChange={(e) => setForm({ ...form, establishment_date: e.target.value })}
                  className={inputClass}
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Complete Center Address *</span>
                <input
                  type="text"
                  required
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="House/Lot No., Street/Purok, Barangay, Lucena City, Quezon"
                  className={inputClass}
                />
              </label>

              {/* Programs Offered Checkboxes */}
              <div className="sm:col-span-2">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Early Childhood Programs Offered *</span>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                  {(templates?.programs_options || []).map((prog) => {
                    const checked = form.programs_offered.includes(prog.key);
                    return (
                      <button
                        key={prog.key}
                        type="button"
                        onClick={() => toggleProgram(prog.key)}
                        className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-semibold transition ${
                          checked
                            ? 'border-[#0f4b94] bg-sky-50 text-[#0f4b94]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>{prog.label}</span>
                        <span className={`flex h-5 w-5 items-center justify-center rounded-md text-xs font-black ${checked ? 'bg-[#0f4b94] text-white' : 'border border-slate-300'}`}>
                          {checked ? '✓' : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  {form.cdc_type === 'public' ? 'Punong Barangay / Barangay Captain *' : 'Administrator / Director / Principal *'}
                </span>
                <input
                  type="text"
                  required
                  value={form.barangay_captain_name}
                  onChange={(e) => setForm({ ...form, barangay_captain_name: e.target.value })}
                  placeholder="Hon. Full Name"
                  className={inputClass}
                />
              </label>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Proposed Child Development Worker (CDW)</span>
                <input
                  type="text"
                  value={form.proposed_cdw_name}
                  onChange={(e) => setForm({ ...form, proposed_cdw_name: e.target.value })}
                  placeholder="Full name of Barangay-nominated CDW"
                  className={inputClass}
                />
              </label>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Proposed CDW Email (For Account Setup)</span>
                <input
                  type="email"
                  value={form.proposed_cdw_email}
                  onChange={(e) => setForm({ ...form, proposed_cdw_email: e.target.value })}
                  placeholder="cdw.name@lucena.gov.ph"
                  className={inputClass}
                />
              </label>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Contact Person</span>
                <input type="text" value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} className={inputClass} />
              </label>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Contact Number</span>
                <input type="text" value={form.contact_number} onChange={(e) => setForm({ ...form, contact_number: e.target.value })} placeholder="09XX-XXX-XXXX" className={inputClass} />
              </label>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Target Max Capacity</span>
                <input type="number" min="1" max="500" value={form.max_capacity} onChange={(e) => setForm({ ...form, max_capacity: e.target.value, capacity_per_session: e.target.value })} className={inputClass} />
              </label>

              <label className="block">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Floor Area (sq.m.)</span>
                <input type="number" min="1" max="5000" value={form.total_area} onChange={(e) => setForm({ ...form, total_area: e.target.value })} className={inputClass} />
              </label>

              <div className="sm:col-span-2">
                <LucenaLocationPickerMap
                  barangayName={barangayName}
                  latitude={form.latitude}
                  longitude={form.longitude}
                  onChange={({ latitude, longitude }) => setForm((p) => ({ ...p, latitude, longitude }))}
                  onAddressDetected={(detectedAddress) => setForm((p) => ({ ...p, address: detectedAddress }))}
                  confirmed={pinConfirmed}
                  onConfirmChange={setPinConfirmed}
                />
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-5">
              <button type="button" onClick={handleNext} className="rounded-xl bg-[#0f4b94] px-6 py-3 text-sm font-black text-white shadow-sm transition hover:bg-[#0b3b76]">
                Continue to {form.cdc_type === 'public' ? 'Appendix B Checklist' : 'Appendix C Checklist'} →
              </button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-slate-900">
                  Step 2: {form.cdc_type === 'public' ? 'Appendix B — Essential Elements of the Public CDC (10 Items)' : 'Appendix C — Private CDC Safety & Building Checklist (5 Items)'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Answer YES or NO for every official ECCD indicator below. CSWDO Staff will verify these during review.
                </p>
              </div>
              <span className={`rounded-full px-3.5 py-1.5 text-xs font-black ${answeredCount === activeChecklist.length ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                {answeredCount} / {activeChecklist.length} Answered
              </span>
            </div>

            <div className="space-y-5">
              {Object.entries(groupedElements).map(([groupName, rows]) => (
                <div key={groupName} className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="bg-slate-50 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-[#0f4b94]">
                    {groupName}
                  </div>
                  <div className="divide-y divide-slate-100 bg-white">
                    {rows.map((row, idx) => {
                      const current = elements[row.id] || {};
                      return (
                        <div key={row.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex-1">
                            <p className="text-sm font-semibold text-slate-900">
                              <span className="mr-1.5 font-black text-[#0f4b94]">{idx + 1}.</span>
                              {row.label}
                            </p>
                            <input
                              type="text"
                              value={current.remarks || ''}
                              onChange={(e) => setElementRemarks(row.id, e.target.value)}
                              placeholder="Optional remarks or verification notes"
                              className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 focus:border-[#0f4b94] focus:bg-white focus:outline-none"
                            />
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {['yes', 'no'].map((choice) => {
                              const selected = current.answer === choice;
                              return (
                                <button
                                  key={choice}
                                  type="button"
                                  onClick={() => setElementAnswer(row.id, choice)}
                                  className={`rounded-xl px-4 py-2 text-xs font-black uppercase transition ${
                                    selected
                                      ? choice === 'yes'
                                        ? 'bg-emerald-600 text-white shadow-sm'
                                        : 'bg-rose-600 text-white shadow-sm'
                                      : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  {choice}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
              <button type="button" onClick={() => setStep(1)} className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">
                ← Back to Appendix A
              </button>
              <button type="button" onClick={handleNext} className="rounded-xl bg-[#0f4b94] px-6 py-3 text-sm font-black text-white shadow-sm hover:bg-[#0b3b76]">
                Continue to Supporting Documents →
              </button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-black text-slate-900">Step 3: Supporting Documents &amp; Submit to CSWDO</h2>
              <p className="mt-1 text-xs text-slate-500">
                Upload PDF, JPG, or PNG files (max 10 MB each). CSWDO Staff and Admin will preview these documents directly inside the review queue.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="block rounded-2xl border-2 border-dashed border-[#0f4b94]/30 bg-sky-50/40 p-5">
                <span className="text-xs font-black uppercase tracking-wide text-[#0f4b94]">
                  {form.cdc_type === 'public' ? 'Barangay Resolution / Endorsement *' : 'SEC Registration Photocopy *'}
                </span>
                <p className="mt-1 text-xs text-slate-600">PDF, JPG, or PNG (up to 10 MB)</p>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => setFiles((p) => ({ ...p, endorsement_file: e.target.files?.[0] || null }))}
                  className="mt-3 block w-full text-xs text-slate-700"
                />
                {files.endorsement_file ? (
                  <p className="mt-2 text-xs font-bold text-emerald-700">Selected: {files.endorsement_file.name}</p>
                ) : existingFiles.endorsement_file ? (
                  <p className="mt-2 text-xs font-semibold text-slate-600">Saved file: {existingFiles.endorsement_file}</p>
                ) : null}
              </label>

              <label className="block rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/60 p-5">
                <span className="text-xs font-black uppercase tracking-wide text-slate-700">
                  Center Facility / Classroom Photo
                </span>
                <p className="mt-1 text-xs text-slate-600">Indoor/outdoor view (PDF, JPG, or PNG)</p>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => setFiles((p) => ({ ...p, facility_photo: e.target.files?.[0] || null }))}
                  className="mt-3 block w-full text-xs text-slate-700"
                />
                {files.facility_photo ? (
                  <p className="mt-2 text-xs font-bold text-emerald-700">Selected: {files.facility_photo.name}</p>
                ) : existingFiles.facility_photo ? (
                  <p className="mt-2 text-xs font-semibold text-slate-600">Saved file: {existingFiles.facility_photo}</p>
                ) : null}
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-600">Barangay Endorsement Notes (Optional)</span>
              <textarea
                rows="3"
                value={form.barangay_remarks}
                onChange={(e) => setForm({ ...form, barangay_remarks: e.target.value })}
                placeholder="Any helpful context for CSWDO Staff & Admin..."
                className={inputClass}
              />
            </label>

            {/* Quick Summary Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <p className="font-black uppercase tracking-wider text-slate-500">Submission Summary</p>
              <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
                <div><span className="text-slate-500">Center:</span> <strong className="text-slate-900">{form.cdc_name}</strong></div>
                <div><span className="text-slate-500">Barangay:</span> <strong className="text-slate-900">{barangayName}</strong></div>
                <div><span className="text-slate-500">Essential Elements:</span> <strong className="text-emerald-700">{answeredCount}/{activeChecklist.length} answered</strong></div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
              <button type="button" onClick={() => setStep(2)} className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">
                ← Back to Checklist
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-emerald-600 px-6 py-3 text-sm font-black text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving ? 'Submitting...' : isEditing ? 'Save & Resubmit Registration' : 'Submit CDC Registration to CSWDO'}
              </button>
            </div>
          </div>
        ) : null}
      </form>
    </div>
  );
}
