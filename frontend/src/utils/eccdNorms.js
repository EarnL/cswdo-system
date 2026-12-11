// Official Revised Philippine ECCD Checklist (Child's Record 2, Ages 3.1–5.11)
// Mirrors core/services/eccd_norms.py for instant live scoring on the client.

export const ECCD_DOMAIN_ORDER = [
  { key: 'gross_motor', shortLabel: 'Gross Motor', label: 'Gross Motor' },
  { key: 'fine_motor', shortLabel: 'Fine Motor', label: 'Fine Motor' },
  { key: 'self_help', shortLabel: 'Self-Help', label: 'Self-Help' },
  { key: 'receptive_language', shortLabel: 'Receptive Lang.', label: 'Receptive Language' },
  { key: 'expressive_language', shortLabel: 'Expressive Lang.', label: 'Expressive Language' },
  { key: 'cognitive', shortLabel: 'Cognitive', label: 'Cognitive' },
  { key: 'social_emotional', shortLabel: 'Social-Emotional', label: 'Social-Emotional' },
];

export const AGE_BRACKET_LABELS = {
  '3.1-4.0': '3.1 – 4.0 years',
  '4.1-5.0': '4.1 – 5.0 years',
  '5.1-5.11': '5.1 – 5.11 years',
};

const SCALED_SCORE_TABLES = {
  '3.1-4.0': {
    gross_motor: [[3, 1], [4, 2], [5, 3], [6, 5], [7, 6], [8, 7], [9, 8], [10, 10], [11, 11], [12, 12], [13, 14]],
    fine_motor: [[3, 2], [4, 4], [5, 5], [6, 6], [7, 8], [8, 9], [9, 10], [10, 12], [11, 14]],
    self_help: [[9, 1], [10, 2], [11, 3], [12, 4], [14, 5], [15, 6], [16, 7], [18, 8], [19, 9], [20, 10], [21, 11], [22, 12], [24, 13], [25, 14], [26, 15], [27, 16]],
    receptive_language: [[1, 3], [2, 5], [3, 7], [4, 10], [5, 12]],
    expressive_language: [[2, 1], [3, 3], [4, 4], [5, 6], [6, 9], [7, 11], [8, 13]],
    cognitive: [[0, 3], [1, 4], [3, 5], [4, 6], [5, 7], [6, 8], [7, 9], [9, 10], [10, 11], [11, 12], [12, 13], [14, 14], [15, 15], [16, 16], [17, 17], [18, 18], [21, 19]],
    social_emotional: [[9, 1], [11, 2], [12, 3], [13, 4], [14, 5], [15, 6], [16, 7], [18, 8], [19, 9], [20, 10], [21, 11], [22, 12], [23, 13], [24, 14]],
  },
  '4.1-5.0': {
    gross_motor: [[5, 1], [6, 2], [7, 4], [8, 5], [9, 7], [10, 8], [11, 9], [12, 11], [13, 13]],
    fine_motor: [[3, 1], [4, 2], [5, 4], [6, 6], [7, 7], [8, 8], [9, 9], [10, 11], [11, 13]],
    self_help: [[15, 1], [16, 2], [17, 3], [18, 4], [19, 5], [20, 6], [21, 7], [22, 8], [23, 9], [24, 10], [25, 11], [26, 12], [27, 13]],
    receptive_language: [[1, 1], [2, 3], [3, 6], [4, 8], [5, 10]],
    expressive_language: [[0, 1], [1, 2], [3, 3], [4, 4], [5, 5], [6, 7], [7, 9], [8, 11]],
    cognitive: [[1, 1], [3, 3], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [10, 9], [11, 10], [12, 11], [14, 12], [15, 13], [17, 14], [18, 15], [20, 16], [21, 17]],
    social_emotional: [[13, 1], [14, 2], [15, 3], [16, 4], [17, 5], [18, 6], [20, 7], [21, 8], [22, 9], [23, 10], [24, 11]],
  },
  '5.1-5.11': {
    gross_motor: [[10, 1], [11, 4], [12, 7], [13, 11]],
    fine_motor: [[5, 1], [6, 3], [7, 5], [8, 7], [9, 9], [10, 10], [11, 12]],
    self_help: [[19, 2], [20, 3], [21, 4], [22, 6], [23, 7], [24, 9], [25, 10], [26, 12], [27, 13]],
    receptive_language: [[2, 1], [3, 4], [4, 8], [5, 11]],
    expressive_language: [[7, 5], [8, 11]],
    cognitive: [[9, 1], [10, 2], [11, 3], [12, 4], [13, 5], [14, 6], [15, 7], [16, 8], [17, 9], [18, 10], [19, 11], [20, 12], [21, 13]],
    social_emotional: [[15, 1], [16, 2], [17, 3], [18, 5], [19, 6], [20, 7], [21, 9], [22, 10], [23, 11], [24, 13]],
  },
};

const STANDARD_SCORE_ANCHORS = {
  29: 37, 30: 38, 31: 40, 32: 41, 33: 43, 34: 44, 35: 45, 36: 47, 37: 48, 38: 50,
  39: 51, 40: 53, 41: 54, 42: 56, 43: 57, 44: 59, 45: 60, 46: 61, 47: 63, 48: 65,
  49: 66, 50: 67, 51: 69, 52: 70, 53: 72, 54: 73, 55: 75, 56: 76, 57: 78, 58: 79,
  59: 81, 60: 82, 61: 84, 62: 85, 63: 87, 64: 88, 65: 89, 66: 91, 67: 92, 68: 94,
  69: 95, 70: 97, 71: 98, 72: 100, 73: 101, 74: 103, 75: 104, 76: 106, 77: 107,
  78: 109, 79: 110, 80: 111, 81: 113, 82: 114, 83: 116, 84: 117, 85: 119, 86: 120,
  87: 122, 88: 123, 89: 125, 90: 126, 91: 128, 92: 129, 93: 130, 94: 132, 95: 133,
  96: 135, 97: 136, 98: 138,
};

export const ECCD_RESULT_META = {
  significant_delay: {
    label: 'Suggests significant delay in overall development',
    shortLabel: 'Significant Delay (≤69)',
    tone: 'bg-rose-50 text-rose-700 border-rose-200',
    note: 'Re-test after 3 months and refer to a developmental specialist or health center for further evaluation.',
  },
  slight_delay: {
    label: 'Suggests slight delay in overall development',
    shortLabel: 'Slight Delay (70–79)',
    tone: 'bg-amber-50 text-amber-800 border-amber-200',
    note: 'Re-test after 6 months and provide targeted home and classroom domain activities.',
  },
  no_concern: {
    label: 'Average overall development',
    shortLabel: 'Average (80–119)',
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    note: 'Child is developing within the expected age range. Continue regular ECCD classroom activities.',
  },
  slightly_advanced: {
    label: 'Suggests slightly advanced development',
    shortLabel: 'Slightly Advanced (120–129)',
    tone: 'bg-sky-50 text-sky-700 border-sky-200',
    note: 'Child demonstrates slightly advanced overall development. Provide enrichment activities.',
  },
  highly_advanced: {
    label: 'Suggests highly advanced development',
    shortLabel: 'Highly Advanced (≥130)',
    tone: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    note: 'Child demonstrates highly advanced overall development. Provide age-appropriate enrichment.',
  },
  // Legacy keys retained cleanly for older records
  needs_monitoring: {
    label: 'Suggests slight delay (Re-test after 3 to 6 months)',
    shortLabel: 'Re-test (3–6 mos)',
    tone: 'bg-amber-50 text-amber-800 border-amber-200',
    note: 'Re-test after 3 to 6 months and monitor developmental progress.',
  },
  for_referral: {
    label: 'Suggests significant delay (For referral)',
    shortLabel: 'For Referral',
    tone: 'bg-rose-50 text-rose-700 border-rose-200',
    note: 'Refer for further developmental evaluation.',
  },
  needs_further_assessment: {
    label: 'Incomplete / For further review',
    shortLabel: 'Incomplete / Review',
    tone: 'bg-slate-100 text-slate-700 border-slate-200',
    note: 'Complete all 109 checklist items to compute the official ECCD Standard Score.',
  },
};

export const OFFICIAL_STANDARD_SCORE_BANDS = [
  { range: '69 and below', key: 'significant_delay', label: 'Suggests significant delay in overall development', action: 'Re-test after 3 mos / Refer for evaluation', tone: 'bg-rose-50 text-rose-700 border-rose-200' },
  { range: '70 – 79', key: 'slight_delay', label: 'Suggests slight delay in overall development', action: 'Re-test after 6 mos / Domain support', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  { range: '80 – 119', key: 'no_concern', label: 'Average overall development', action: 'Developing within expected range', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { range: '120 – 129', key: 'slightly_advanced', label: 'Suggests slightly advanced development', action: 'Provide enrichment activities', tone: 'bg-sky-50 text-sky-700 border-sky-200' },
  { range: '130 and above', key: 'highly_advanced', label: 'Suggests highly advanced development', action: 'Provide age-appropriate enrichment', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
];

function parseIsoDate(value) {
  if (!value) return null;
  const text = String(value).trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export function computeEccdAge(dateOfBirth, assessmentDate, fallbackAge = null) {
  const dob = parseIsoDate(dateOfBirth);
  const now = new Date();
  const ref = parseIsoDate(assessmentDate) || {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };

  if (dob && (ref.year > dob.year || (ref.year === dob.year && (ref.month > dob.month || (ref.month === dob.month && ref.day >= dob.day))))) {
    let years = ref.year - dob.year;
    let months = ref.month - dob.month;
    let days = ref.day - dob.day;
    if (days < 0) {
      days += 30;
      months -= 1;
    }
    if (months < 0) {
      months += 12;
      years -= 1;
    }
    const totalMonths = years * 12 + months;
    let bracket = '4.1-5.0';
    let outOfRangeNote = '';
    if (totalMonths <= 48) {
      bracket = '3.1-4.0';
      if (totalMonths < 37) {
        outOfRangeNote = "Child is below 3 years, 1 month (Child's Record 1 range); using 3.1–4.0 baseline table.";
      }
    } else if (totalMonths <= 60) {
      bracket = '4.1-5.0';
    } else {
      bracket = '5.1-5.11';
      if (totalMonths > 71) {
        outOfRangeNote = 'Child is above 5 years, 11 months; using 5.1–5.11 upper table.';
      }
    }
    return {
      years,
      months,
      days,
      total_months: totalMonths,
      label: `${years} yr${years === 1 ? '' : 's'}, ${months} mo${months === 1 ? '' : 's'}`,
      decimal_label: `${years}.${months}`,
      bracket,
      bracket_label: AGE_BRACKET_LABELS[bracket],
      is_estimated: false,
      out_of_range_note: outOfRangeNote,
    };
  }

  const parsedAge = Number.isFinite(Number(fallbackAge)) && Number(fallbackAge) > 0 ? Math.floor(Number(fallbackAge)) : 4;
  const bracket = parsedAge <= 3 ? '3.1-4.0' : parsedAge === 4 ? '4.1-5.0' : '5.1-5.11';
  return {
    years: parsedAge,
    months: 0,
    days: 0,
    total_months: parsedAge * 12,
    label: `Approx. ${parsedAge} yrs (enter DOB for exact months)`,
    decimal_label: `${parsedAge}.0`,
    bracket,
    bracket_label: AGE_BRACKET_LABELS[bracket],
    is_estimated: true,
    out_of_range_note: 'Date of Birth not recorded; age bracket estimated from integer age.',
  };
}

export function rawToScaledScore(domainKey, rawScore, bracket = '4.1-5.0') {
  const table = SCALED_SCORE_TABLES[bracket] || SCALED_SCORE_TABLES['4.1-5.0'];
  const entries = table[domainKey];
  if (!entries) return 10;
  const raw = Math.max(0, Math.floor(Number(rawScore) || 0));
  for (const [maxRaw, scaled] of entries) {
    if (raw <= maxRaw) return scaled;
  }
  return entries[entries.length - 1][1];
}

export function interpretScaledScore(scaledScore) {
  if (scaledScore === null || scaledScore === undefined || scaledScore === '') {
    return { value: 'not_scored', label: 'Not scored', tone: 'bg-slate-100 text-slate-600 border-slate-200', requires_attention: false };
  }
  const value = Number(scaledScore);
  if (value <= 3) return { value: 'significant_delay', label: 'Significant delay (1–3)', tone: 'bg-rose-50 text-rose-700 border-rose-200', requires_attention: true };
  if (value <= 6) return { value: 'slight_delay', label: 'Slight delay (4–6)', tone: 'bg-amber-50 text-amber-800 border-amber-200', requires_attention: true };
  if (value <= 13) return { value: 'average', label: 'Average (7–13)', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200', requires_attention: false };
  if (value <= 16) return { value: 'slightly_advanced', label: 'Slightly advanced (14–16)', tone: 'bg-sky-50 text-sky-700 border-sky-200', requires_attention: false };
  return { value: 'highly_advanced', label: 'Highly advanced (17–19)', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200', requires_attention: false };
}

export function sumScaledToStandardScore(sumOfScaled) {
  const total = Math.round(Number(sumOfScaled));
  if (!Number.isFinite(total)) return null;
  if (STANDARD_SCORE_ANCHORS[total] !== undefined) return STANDARD_SCORE_ANCHORS[total];
  return Math.max(20, Math.min(160, Math.round(100 + (total - 72.17) * 1.464)));
}

export function interpretStandardScore(standardScore) {
  if (standardScore === null || standardScore === undefined || standardScore === '') {
    return 'needs_further_assessment';
  }
  const score = Number(standardScore);
  if (!Number.isFinite(score) || score <= 0) return 'needs_further_assessment';
  if (score <= 69) return 'significant_delay';
  if (score <= 79) return 'slight_delay';
  if (score <= 119) return 'no_concern';
  if (score <= 129) return 'slightly_advanced';
  return 'highly_advanced';
}
