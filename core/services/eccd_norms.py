"""Official Revised Philippine ECCD Checklist (Child's Record 2, Ages 3.1–5.11) norm tables & age computation."""
from datetime import date, datetime


# Scaled Score Equivalent of Raw Scores (Child's Record 2)
# Each entry maps domain_key -> list of (max_raw_inclusive, scaled_score) tuples, sorted ascending by raw score.
# Domain item totals:
#   gross_motor=13, fine_motor=11, self_help=27, receptive_language=5,
#   expressive_language=8, cognitive=21, social_emotional=24  (Total = 109 items)
SCALED_SCORE_TABLES = {
    '3.1-4.0': {
        'gross_motor': [
            (3, 1), (4, 2), (5, 3), (6, 5), (7, 6), (8, 7),
            (9, 8), (10, 10), (11, 11), (12, 12), (13, 14),
        ],
        'fine_motor': [
            (3, 2), (4, 4), (5, 5), (6, 6), (7, 8),
            (8, 9), (9, 10), (10, 12), (11, 14),
        ],
        'self_help': [
            (9, 1), (10, 2), (11, 3), (12, 4), (14, 5), (15, 6),
            (16, 7), (18, 8), (19, 9), (20, 10), (21, 11), (22, 12),
            (24, 13), (25, 14), (26, 15), (27, 16),
        ],
        'receptive_language': [
            (1, 3), (2, 5), (3, 7), (4, 10), (5, 12),
        ],
        'expressive_language': [
            (2, 1), (3, 3), (4, 4), (5, 6), (6, 9), (7, 11), (8, 13),
        ],
        'cognitive': [
            (0, 3), (1, 4), (3, 5), (4, 6), (5, 7), (6, 8), (7, 9),
            (9, 10), (10, 11), (11, 12), (12, 13), (14, 14), (15, 15),
            (16, 16), (17, 17), (18, 18), (21, 19),
        ],
        'social_emotional': [
            (9, 1), (11, 2), (12, 3), (13, 4), (14, 5), (15, 6),
            (16, 7), (18, 8), (19, 9), (20, 10), (21, 11), (22, 12),
            (23, 13), (24, 14),
        ],
    },
    '4.1-5.0': {
        'gross_motor': [
            (5, 1), (6, 2), (7, 4), (8, 5), (9, 7),
            (10, 8), (11, 9), (12, 11), (13, 13),
        ],
        'fine_motor': [
            (3, 1), (4, 2), (5, 4), (6, 6), (7, 7),
            (8, 8), (9, 9), (10, 11), (11, 13),
        ],
        'self_help': [
            (15, 1), (16, 2), (17, 3), (18, 4), (19, 5), (20, 6),
            (21, 7), (22, 8), (23, 9), (24, 10), (25, 11), (26, 12), (27, 13),
        ],
        'receptive_language': [
            (1, 1), (2, 3), (3, 6), (4, 8), (5, 10),
        ],
        'expressive_language': [
            (0, 1), (1, 2), (3, 3), (4, 4), (5, 5), (6, 7), (7, 9), (8, 11),
        ],
        'cognitive': [
            (1, 1), (3, 3), (4, 4), (5, 5), (6, 6), (7, 7), (8, 8),
            (10, 9), (11, 10), (12, 11), (14, 12), (15, 13), (17, 14),
            (18, 15), (20, 16), (21, 17),
        ],
        'social_emotional': [
            (13, 1), (14, 2), (15, 3), (16, 4), (17, 5), (18, 6),
            (20, 7), (21, 8), (22, 9), (23, 10), (24, 11),
        ],
    },
    '5.1-5.11': {
        'gross_motor': [
            (10, 1), (11, 4), (12, 7), (13, 11),
        ],
        'fine_motor': [
            (5, 1), (6, 3), (7, 5), (8, 7), (9, 9), (10, 10), (11, 12),
        ],
        'self_help': [
            (19, 2), (20, 3), (21, 4), (22, 6), (23, 7),
            (24, 9), (25, 10), (26, 12), (27, 13),
        ],
        'receptive_language': [
            (2, 1), (3, 4), (4, 8), (5, 11),
        ],
        'expressive_language': [
            (7, 5), (8, 11),
        ],
        'cognitive': [
            (9, 1), (10, 2), (11, 3), (12, 4), (13, 5), (14, 6), (15, 7),
            (16, 8), (17, 9), (18, 10), (19, 11), (20, 12), (21, 13),
        ],
        'social_emotional': [
            (15, 1), (16, 2), (17, 3), (18, 5), (19, 6),
            (20, 7), (21, 9), (22, 10), (23, 11), (24, 13),
        ],
    },
}

AGE_BRACKET_LABELS = {
    '3.1-4.0': '3.1 – 4.0 years',
    '4.1-5.0': '4.1 – 5.0 years',
    '5.1-5.11': '5.1 – 5.11 years',
}

# Verified Standard Score Equivalent of Sums of Scaled Scores (Child's Record 2)
# Official anchors: 29->37, 30->38, 31->40, ..., 70->97, 71->98, 72->100, ..., 98->138
STANDARD_SCORE_ANCHORS = {
    29: 37, 30: 38, 31: 40, 32: 41, 33: 43, 34: 44, 35: 45, 36: 47, 37: 48, 38: 50,
    39: 51, 40: 53, 41: 54, 42: 56, 43: 57, 44: 59, 45: 60, 46: 61, 47: 63, 48: 65,
    49: 66, 50: 67, 51: 69, 52: 70, 53: 72, 54: 73, 55: 75, 56: 76, 57: 78, 58: 79,
    59: 81, 60: 82, 61: 84, 62: 85, 63: 87, 64: 88, 65: 89, 66: 91, 67: 92, 68: 94,
    69: 95, 70: 97, 71: 98, 72: 100, 73: 101, 74: 103, 75: 104, 76: 106, 77: 107,
    78: 109, 79: 110, 80: 111, 81: 113, 82: 114, 83: 116, 84: 117, 85: 119, 86: 120,
    87: 122, 88: 123, 89: 125, 90: 126, 91: 128, 92: 129, 93: 130, 94: 132, 95: 133,
    96: 135, 97: 136, 98: 138,
}

RESULT_LABELS = {
    'significant_delay': 'Suggests significant delay in overall development',
    'slight_delay': 'Suggests slight delay in overall development',
    'no_concern': 'Average overall development',
    'slightly_advanced': 'Suggests slightly advanced development',
    'highly_advanced': 'Suggests highly advanced development',
    # Legacy keys retained for historical saved records
    'needs_monitoring': 'Suggests slight delay (Re-test after 3 to 6 months)',
    'for_referral': 'Suggests significant delay (For referral)',
    'needs_further_assessment': 'Incomplete / For further review',
}

RESULT_ACTIONS = {
    'significant_delay': 'Re-test after 3 months and refer to a developmental specialist or health center for further evaluation.',
    'slight_delay': 'Re-test after 6 months and provide targeted home and classroom domain activities.',
    'no_concern': 'Child is developing within the expected age range. Continue regular ECCD classroom activities.',
    'slightly_advanced': 'Child demonstrates slightly advanced overall development. Provide enrichment activities.',
    'highly_advanced': 'Child demonstrates highly advanced overall development. Provide age-appropriate enrichment.',
    'needs_monitoring': 'Re-test after 3 to 6 months and monitor developmental progress.',
    'for_referral': 'Refer for further developmental evaluation.',
    'needs_further_assessment': 'Complete all 109 checklist items to compute the official ECCD Standard Score.',
}


def _parse_date(value):
    if value is None or value == '':
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()[:10]
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def compute_eccd_age(date_of_birth, assessment_date=None, fallback_age=None):
    """Compute chronological age in Years & Months using the official ECCD 30-day rule (no rounding)."""
    dob = _parse_date(date_of_birth)
    ref = _parse_date(assessment_date) or date.today()

    if dob and ref >= dob:
        years = ref.year - dob.year
        months = ref.month - dob.month
        days = ref.day - dob.day
        if days < 0:
            days += 30
            months -= 1
        if months < 0:
            months += 12
            years -= 1
        total_months = years * 12 + months
        out_of_range_note = ''
        if total_months <= 48:
            bracket = '3.1-4.0'
            if total_months < 37:
                out_of_range_note = "Child is below 3 years, 1 month (Child's Record 1 range); using 3.1–4.0 baseline table."
        elif total_months <= 60:
            bracket = '4.1-5.0'
        else:
            bracket = '5.1-5.11'
            if total_months > 71:
                out_of_range_note = "Child is above 5 years, 11 months; using 5.1–5.11 upper table."
        return {
            'years': years,
            'months': months,
            'days': days,
            'total_months': total_months,
            'label': f'{years} yr{"s" if years != 1 else ""}, {months} mo{"s" if months != 1 else ""}',
            'decimal_label': f'{years}.{months}',
            'bracket': bracket,
            'bracket_label': AGE_BRACKET_LABELS[bracket],
            'is_estimated': False,
            'out_of_range_note': out_of_range_note,
        }

    # Graceful fallback when DOB is missing on a child record
    try:
        age_num = int(fallback_age) if fallback_age not in (None, '') else 4
    except (TypeError, ValueError):
        age_num = 4
    if age_num <= 3:
        bracket = '3.1-4.0'
    elif age_num == 4:
        bracket = '4.1-5.0'
    else:
        bracket = '5.1-5.11'
    return {
        'years': age_num,
        'months': 0,
        'days': 0,
        'total_months': age_num * 12,
        'label': f'Approx. {age_num} yrs (enter DOB for exact months)',
        'decimal_label': f'{age_num}.0',
        'bracket': bracket,
        'bracket_label': AGE_BRACKET_LABELS[bracket],
        'is_estimated': True,
        'out_of_range_note': 'Date of Birth not recorded; age bracket estimated from integer age.',
    }


def raw_to_scaled_score(domain_key, raw_score, bracket='4.1-5.0'):
    """Convert domain raw score to official ECCD Scaled Score (1–19) for the child's age bracket."""
    table = SCALED_SCORE_TABLES.get(bracket) or SCALED_SCORE_TABLES['4.1-5.0']
    entries = table.get(domain_key)
    if not entries:
        return 10
    raw = max(0, int(raw_score))
    for max_raw, scaled in entries:
        if raw <= max_raw:
            return scaled
    return entries[-1][1]


def scaled_score_interpretation(scaled_score):
    """Official ECCD Scaled Score domain interpretation (1–19)."""
    if scaled_score is None:
        return {'value': 'not_scored', 'label': 'Not scored', 'requires_attention': False}
    value = int(scaled_score)
    if value <= 3:
        return {'value': 'significant_delay', 'label': 'Suggests significant delay', 'requires_attention': True}
    if value <= 6:
        return {'value': 'slight_delay', 'label': 'Suggests slight delay', 'requires_attention': True}
    if value <= 13:
        return {'value': 'average', 'label': 'Average development', 'requires_attention': False}
    if value <= 16:
        return {'value': 'slightly_advanced', 'label': 'Slightly advanced', 'requires_attention': False}
    return {'value': 'highly_advanced', 'label': 'Highly advanced', 'requires_attention': False}


def sum_scaled_to_standard_score(sum_of_scaled_scores):
    """Convert Sum of Scaled Scores (7 domains) to official ECCD Standard Score."""
    total = int(sum_of_scaled_scores)
    if total in STANDARD_SCORE_ANCHORS:
        return STANDARD_SCORE_ANCHORS[total]
    # Monotonic extension of the official ECCD norm curve (mean=100, SD=15 at sum=72)
    computed = int(round(100 + (total - 72.17) * 1.464))
    return max(20, min(160, computed))


def interpret_standard_score(standard_score):
    """Map ECCD Standard Score to the 5 official Child's Record 2 interpretation bands."""
    if standard_score is None:
        key = 'needs_further_assessment'
    else:
        score = float(standard_score)
        if score <= 69:
            key = 'significant_delay'
        elif score <= 79:
            key = 'slight_delay'
        elif score <= 119:
            key = 'no_concern'
        elif score <= 129:
            key = 'slightly_advanced'
        else:
            key = 'highly_advanced'
    return {
        'result': key,
        'label': RESULT_LABELS[key],
        'action': RESULT_ACTIONS[key],
    }
