"""Server-side Revised Philippine ECCD Checklist (Child's Record 2) scoring & norm conversion."""
from math import floor, isfinite
from rest_framework.exceptions import ValidationError

from core.services.eccd_norms import (
    RESULT_ACTIONS,
    RESULT_LABELS,
    compute_eccd_age,
    interpret_standard_score,
    raw_to_scaled_score,
    scaled_score_interpretation,
    sum_scaled_to_standard_score,
)
from core.services.special_needs_summary import DOMAINS


def score_assessment(
    checklist,
    supplied_scores,
    date_of_birth=None,
    assessment_date=None,
    fallback_age=None,
):
    if not isinstance(checklist, dict) or not isinstance(supplied_scores, dict):
        raise ValidationError({'checklist': 'Use checklist and score objects.'})
    known_domains = {domain['key'] for domain in DOMAINS}
    if set(checklist) - known_domains:
        raise ValidationError({'checklist': 'Unknown assessment domain.'})

    age_info = compute_eccd_age(
        date_of_birth=date_of_birth,
        assessment_date=assessment_date,
        fallback_age=fallback_age,
    )
    bracket = age_info['bracket']

    def number(value, field):
        if value in ('', None):
            return None
        try:
            result = float(value)
        except (TypeError, ValueError, OverflowError):
            raise ValidationError({'domain_scores': f'{field} must be numeric.'})
        if isinstance(value, bool) or not isfinite(result) or result < 0:
            raise ValidationError({'domain_scores': f'{field} must be a finite nonnegative number.'})
        return result

    raw_scaled_supplied = supplied_scores.get('scaled_scores', {})
    if not isinstance(raw_scaled_supplied, dict) or set(raw_scaled_supplied) - known_domains:
        raise ValidationError({'domain_scores': 'Use scaled scores for known domains only.'})

    validated_manual_scaled = {}
    for domain_key, value in raw_scaled_supplied.items():
        numeric = number(value, 'Scaled score')
        if numeric is not None:
            if not numeric.is_integer() or not 1 <= numeric <= 19:
                raise ValidationError({'domain_scores': 'Scaled scores must be whole numbers from 1 to 19.'})
            validated_manual_scaled[domain_key] = int(numeric)

    manual_override = bool(supplied_scores.get('manual_override'))
    supplied_standard = number(supplied_scores.get('standard_score'), 'Standard score')

    normalized, scores = {}, {}
    computed_scaled = {}
    total_present = total_answered = 0

    for domain in DOMAINS:
        key = domain['key']
        rows = checklist.get(key, [])
        if not isinstance(rows, list):
            raise ValidationError({'checklist': 'Each domain must contain a list of items.'})
        known = {f'{key}_{index + 1}': label for index, label in enumerate(domain['items'])}
        by_id = {}
        for row in rows:
            if not isinstance(row, dict) or not isinstance(row.get('id'), str) or row['id'] not in known or row['id'] in by_id:
                raise ValidationError({'checklist': 'Unknown or duplicate checklist item.'})
            if row.get('present', '') not in ('', 'present', 'unable'):
                raise ValidationError({'checklist': 'Use present, unable, or an unanswered item.'})
            by_id[row['id']] = row
        normalized[key] = [
            dict(
                id=identity,
                label=label,
                present=by_id.get(identity, {}).get('present', ''),
                comments=str(by_id.get(identity, {}).get('comments', '')),
            )
            for identity, label in known.items()
        ]
        present = sum(row['present'] == 'present' for row in normalized[key])
        unable = sum(row['present'] == 'unable' for row in normalized[key])
        answered = present + unable
        auto_scaled = raw_to_scaled_score(key, present, bracket) if answered else None
        effective_scaled = (
            validated_manual_scaled.get(key, auto_scaled)
            if manual_override
            else auto_scaled
        )
        if effective_scaled is not None:
            computed_scaled[key] = effective_scaled
        scaled_meta = scaled_score_interpretation(effective_scaled)
        scores[key] = dict(
            raw_score=present,
            unable_score=unable,
            total=len(known),
            percent=floor(present / answered * 100 + 0.5) if answered else 0,
            scaled_score=effective_scaled,
            auto_scaled_score=auto_scaled,
            scaled_status=scaled_meta['value'],
            scaled_label=scaled_meta['label'],
        )
        total_present += present
        total_answered += answered

    all_domains_scaled = len(computed_scaled) == len(DOMAINS)
    sum_of_scaled = sum(computed_scaled.values()) if all_domains_scaled else None
    auto_standard = sum_scaled_to_standard_score(sum_of_scaled) if sum_of_scaled is not None else None

    # Honor an explicit supplied standard_score (e.g., manual override or API callers providing an official score),
    # otherwise auto-compute from the official ECCD Child's Record 2 norm tables.
    if supplied_standard is not None and supplied_standard > 0 and (manual_override or not all_domains_scaled or supplied_scores.get('standard_score') not in ('', None)):
        effective_standard = int(round(supplied_standard))
        used_auto = False
    else:
        effective_standard = auto_standard
        used_auto = True

    if total_answered == 0 and not (supplied_standard is not None and supplied_standard > 0):
        result = 'needs_further_assessment'
        interpretation_label = RESULT_LABELS[result]
        recommended_action = RESULT_ACTIONS[result]
    else:
        interp = interpret_standard_score(effective_standard)
        result = interp['result']
        interpretation_label = interp['label']
        recommended_action = interp['action']

    scores.update(
        scaled_scores=computed_scaled,
        sum_of_scaled_scores=sum_of_scaled,
        standard_score=effective_standard if effective_standard is not None else '',
        auto_standard_score=auto_standard,
        manual_override=manual_override,
        auto_computed=used_auto,
        age_info=age_info,
        interpretation=interpretation_label,
        recommended_action=recommended_action,
    )
    return normalized, scores, result
