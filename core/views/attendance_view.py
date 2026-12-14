from datetime import date as date_cls
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.models import CDC, Child, ChildAttendance

VALID_STATUSES = {
    ChildAttendance.STATUS_PRESENT,
    ChildAttendance.STATUS_ABSENT,
    ChildAttendance.STATUS_EXCUSED,
}


def _parse_date(raw):
    if not raw:
        return timezone.localdate()
    try:
        return date_cls.fromisoformat(str(raw).strip()[:10])
    except ValueError:
        return None


def _resolve_target_cdc(user, cdc_id_param=None):
    role = getattr(user, 'role', '')
    if role == 'cdw':
        return CDC.objects.select_related('barangay').filter(assigned_cdw=user).first()
    if role in ('admin', 'staff'):
        qs = CDC.objects.select_related('barangay').order_by('name')
        if cdc_id_param:
            return qs.filter(id=cdc_id_param).first()
        return qs.first()
    return None


def _build_attendance_payload(user, target_cdc, target_date):
    role = getattr(user, 'role', '')
    can_edit = role == 'cdw' and target_cdc is not None and target_cdc.assigned_cdw_id == user.id
    cdc_list = []
    if role in ('admin', 'staff'):
        cdc_list = [
            {
                'id': c.id,
                'name': c.name,
                'barangay': c.barangay.name if c.barangay else '',
            }
            for c in CDC.objects.select_related('barangay').order_by('name')
        ]

    if not target_cdc:
        return {
            'date': target_date.isoformat(),
            'cdc': None,
            'cdcs': cdc_list,
            'can_edit': False,
            'summary': {
                'total_children': 0,
                'present_count': 0,
                'absent_count': 0,
                'excused_count': 0,
                'recorded_count': 0,
                'attendance_rate_pct': 0.0,
                'is_saved_for_date': False,
            },
            'recent_dates': [],
            'rows': [],
        }

    children = list(
        Child.objects.filter(cdc=target_cdc, current_status='enrolled')
        .order_by('last_name', 'first_name')
    )
    child_ids = [c.id for c in children]

    day_records = {
        rec.child_id: rec
        for rec in ChildAttendance.objects.filter(cdc=target_cdc, date=target_date, child_id__in=child_ids)
    }

    cumulative = {
        row['child_id']: row
        for row in ChildAttendance.objects.filter(child_id__in=child_ids)
        .values('child_id')
        .annotate(
            total_days=Count('id'),
            present_days=Count('id', filter=Q(status=ChildAttendance.STATUS_PRESENT)),
        )
    }

    rows = []
    present_count = 0
    absent_count = 0
    excused_count = 0
    for child in children:
        rec = day_records.get(child.id)
        row_status = rec.status if rec else ChildAttendance.STATUS_PRESENT
        if row_status == ChildAttendance.STATUS_PRESENT:
            present_count += 1
        elif row_status == ChildAttendance.STATUS_ABSENT:
            absent_count += 1
        elif row_status == ChildAttendance.STATUS_EXCUSED:
            excused_count += 1

        stats = cumulative.get(child.id, {})
        total_days = int(stats.get('total_days') or 0)
        present_days = int(stats.get('present_days') or 0)
        rate = round((present_days / total_days) * 100, 1) if total_days > 0 else None

        rows.append({
            'child_id': child.id,
            'full_name': f'{child.first_name} {child.last_name}'.strip() or child.name,
            'age': child.age,
            'gender': getattr(child, 'sex', '') or '',
            'guardian_name': getattr(child, 'guardian_name', '') or '',
            'status': row_status,
            'remarks': rec.remarks if rec else '',
            'saved_for_date': rec is not None,
            'total_days': total_days,
            'present_days': present_days,
            'attendance_rate': rate,
        })

    total_children = len(rows)
    recorded_count = len(day_records)
    rate_pct = round((present_count / total_children) * 100, 1) if total_children > 0 else 0.0

    recent_dates = [
        d.isoformat()
        for d in ChildAttendance.objects.filter(cdc=target_cdc)
        .values_list('date', flat=True)
        .distinct()
        .order_by('-date')[:10]
    ]

    return {
        'date': target_date.isoformat(),
        'cdc': {
            'id': target_cdc.id,
            'name': target_cdc.name,
            'barangay': target_cdc.barangay.name if target_cdc.barangay else '',
        },
        'cdcs': cdc_list,
        'can_edit': can_edit,
        'summary': {
            'total_children': total_children,
            'present_count': present_count,
            'absent_count': absent_count,
            'excused_count': excused_count,
            'recorded_count': recorded_count,
            'attendance_rate_pct': rate_pct,
            'is_saved_for_date': recorded_count > 0,
        },
        'recent_dates': recent_dates,
        'rows': rows,
    }


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def attendance_sheet(request):
    role = getattr(request.user, 'role', '')
    if role not in ('cdw', 'admin', 'staff'):
        return Response({'detail': 'Not authorized to view class attendance.'}, status=status.HTTP_403_FORBIDDEN)

    target_date = _parse_date(request.query_params.get('date'))
    if target_date is None:
        return Response({'detail': 'Invalid date format. Use YYYY-MM-DD.'}, status=status.HTTP_400_BAD_REQUEST)

    target_cdc = _resolve_target_cdc(request.user, request.query_params.get('cdc_id'))
    return Response(_build_attendance_payload(request.user, target_cdc, target_date))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def attendance_bulk_save(request):
    if getattr(request.user, 'role', '') != 'cdw':
        return Response(
            {'detail': 'Only assigned Child Development Workers can record or edit daily class attendance.'},
            status=status.HTTP_403_FORBIDDEN,
        )

    target_cdc = _resolve_target_cdc(request.user)
    if not target_cdc:
        return Response({'detail': 'No assigned Child Development Center found.'}, status=status.HTTP_400_BAD_REQUEST)

    target_date = _parse_date(request.data.get('date'))
    if target_date is None:
        return Response({'detail': 'Invalid date format. Use YYYY-MM-DD.'}, status=status.HTTP_400_BAD_REQUEST)

    entries = request.data.get('entries')
    if not isinstance(entries, list) or not entries:
        return Response({'detail': 'Provide at least one attendance entry.'}, status=status.HTTP_400_BAD_REQUEST)

    valid_child_ids = set(
        Child.objects.filter(cdc=target_cdc, current_status='enrolled').values_list('id', flat=True)
    )

    with transaction.atomic():
        for entry in entries:
            child_id = entry.get('child_id')
            entry_status = str(entry.get('status') or ChildAttendance.STATUS_PRESENT).strip().lower()
            remarks = str(entry.get('remarks') or '').strip()[:255]
            if child_id not in valid_child_ids:
                continue
            if entry_status not in VALID_STATUSES:
                return Response(
                    {'detail': f'Invalid attendance status: {entry_status}'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            ChildAttendance.objects.update_or_create(
                child_id=child_id,
                date=target_date,
                defaults={
                    'cdc': target_cdc,
                    'status': entry_status,
                    'remarks': remarks,
                    'recorded_by': request.user,
                },
            )

    payload = _build_attendance_payload(request.user, target_cdc, target_date)
    payload['message'] = f'Saved daily attendance for {target_date.isoformat()}.'
    return Response(payload)
