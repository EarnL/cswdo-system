"""Shared deadlines retaining the existing 15th-after-period rule."""
from datetime import date
from zoneinfo import ZoneInfo


def report_deadline(year, period_type='quarterly', month=0, quarter=0):
    year, month, quarter = int(year), int(month or 0), int(quarter or 0)
    if period_type == 'monthly' and 1 <= month <= 12:
        end_month = month
    elif period_type == 'annual':
        end_month = 12
    elif period_type == 'quarterly' and 1 <= quarter <= 4:
        end_month = quarter * 3
    else:
        raise ValueError('Select a valid reporting period.')
    return date(year + (end_month == 12), end_month % 12 + 1, 15)


def submission_date(stamp):
    return stamp.astimezone(ZoneInfo('Asia/Manila')).date() if stamp.tzinfo else stamp.date()
