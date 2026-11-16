"""Server-side equivalent of the existing ECCD screen; no norm conversion."""
from math import floor, isfinite
from rest_framework.exceptions import ValidationError
from core.services.special_needs_summary import DOMAINS


def score_assessment(checklist, supplied_scores):
    if not isinstance(checklist, dict) or not isinstance(supplied_scores, dict):
        raise ValidationError({'checklist': 'Use checklist and score objects.'})
    known_domains = {domain['key'] for domain in DOMAINS}
    if set(checklist) - known_domains:
        raise ValidationError({'checklist': 'Unknown assessment domain.'})
    normalized, scores = {}, {}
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
        normalized[key] = [dict(id=identity, label=label,
            present=by_id.get(identity, {}).get('present', ''),
            comments=str(by_id.get(identity, {}).get('comments', ''))) for identity, label in known.items()]
        present = sum(row['present'] == 'present' for row in normalized[key])
        unable = sum(row['present'] == 'unable' for row in normalized[key])
        answered = present + unable
        scores[key] = dict(raw_score=present, unable_score=unable, total=len(known),
                           percent=floor(present / answered * 100 + 0.5) if answered else 0)
        total_present += present
        total_answered += answered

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

    scaled = supplied_scores.get('scaled_scores', {})
    if not isinstance(scaled, dict) or set(scaled) - known_domains:
        raise ValidationError({'domain_scores': 'Use scaled scores for known domains only.'})
    for value in scaled.values():
        numeric = number(value, 'Scaled score')
        if numeric is not None and (not numeric.is_integer() or not 1 <= numeric <= 19):
            raise ValidationError({'domain_scores': 'Scaled scores must be whole numbers from 1 to 19.'})
    standard = number(supplied_scores.get('standard_score'), 'Standard score')
    percent = floor(total_present / total_answered * 100 + 0.5) if total_answered else 0
    if standard and standard > 0:
        result = 'for_referral' if standard >= 120 else 'no_concern' if standard >= 80 else 'needs_monitoring'
    else:
        result = ('needs_further_assessment' if not total_answered else
                  'for_referral' if percent >= 95 else 'no_concern' if percent >= 80 else 'needs_monitoring')
    labels = {'for_referral': 'Suggests advanced development', 'no_concern': 'Average development',
              'needs_monitoring': 'Re-test after 3 to 6 months', 'needs_further_assessment': 'For further review'}
    scores.update(scaled_scores=scaled, standard_score=supplied_scores.get('standard_score', ''), interpretation=labels[result])
    return normalized, scores, result
