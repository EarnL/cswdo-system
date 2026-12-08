"""Serve uploads through current ownership checks, including browser image links."""
import csv
import io
import os
from django.apps import apps
from django.conf import settings
from django.db.models import FileField
from django.http import FileResponse, Http404, HttpResponse
from rest_framework.decorators import api_view, permission_classes, authentication_classes
from rest_framework.response import Response
from rest_framework.permissions import AllowAny
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework.exceptions import AuthenticationFailed

SAFE_INLINE_EXTENSIONS = {'.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif'}
SANDBOXED_HTML_EXTENSIONS = {'.html', '.htm'}


class MediaAuthenticationCookieMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        # Reuse the existing short-lived access credential for ordinary <img>/<a>
        # requests, which cannot add the SPA's Authorization header.
        header = request.META.get('HTTP_AUTHORIZATION', '')
        if 'media_access' not in response.cookies and header.startswith('Bearer ') and getattr(request, 'user', None) and request.user.is_authenticated:
            response.set_cookie('media_access', header[7:], httponly=True,
                                secure=request.is_secure(), samesite='Lax', path=settings.MEDIA_URL)
        return response


@api_view(['POST'])
@authentication_classes([])
@permission_classes([AllowAny])
def clear_media_session(request):
    response = Response({'status': 'signed out'})
    response.delete_cookie('media_access', path=settings.MEDIA_URL, samesite='Lax')
    return response


def can_read_file(user, obj):
    if user.role in ('admin', 'staff'):
        return True
    label = obj._meta.model_name
    # Do not expose private child, report, pre-opening, or curriculum uploads to unrelated offices.
    if label in ('child', 'report', 'reportdraft', 'specialneedsassessment', 'preopeningrequirement', 'curriculumplan'):
        if user.role != 'cdw':
            return False
        cdc = getattr(obj, 'cdc', None)
        return bool(cdc and cdc.assigned_cdw_id == user.pk)
    cdc = getattr(obj, 'cdc', None)
    if cdc:
        if user.role == 'cdw':
            return cdc.assigned_cdw_id == user.pk
        return user.role in ('planning', 'city_planning')
    if label == 'user':
        return True  # Profile pictures are already part of authenticated user displays.
    if label == 'curriculumguide':
        return user.role == 'cdw' and obj.status == 'active'
    if label in ('populationdatasubmission', 'populationdatahistory'):
        if user.role == 'cho':
            owner_id = getattr(obj, 'submitted_by_id', None)
            if owner_id is None and hasattr(obj, 'submission'):
                owner_id = getattr(obj.submission, 'submitted_by_id', None)
            return owner_id == user.pk
        return user.role in ('planning', 'city_planning')
    return False


def _regenerate_ephemeral_file(model_name, field_name, obj, ext):
    """Rebuild generated PDF/HTML/CSV artifacts when ephemeral server disks reset."""
    from core.services.report_file_service import ReportFileService
    from core.report_definitions import get_cdc_periodic_report_definition, get_quarterly_report_definition

    if model_name == 'report':
        definition = get_quarterly_report_definition(obj.report_type)
        periodic_definition = get_cdc_periodic_report_definition(obj.report_type)
        if ext == '.pdf' or field_name == 'pdf_attachment':
            if definition:
                return ReportFileService._render_quarterly_report_pdf(obj, definition), 'application/pdf'
            if periodic_definition:
                return ReportFileService._render_periodic_report_pdf(obj, periodic_definition), 'application/pdf'
            lines = [
                'CITY GOVERNMENT OF LUCENA — CSWDO',
                obj.title or obj.get_report_type_display(),
                f'Center: {obj.cdc.name}',
                f'Status: {obj.get_status_display()}',
                obj.summary or '',
            ]
            return ReportFileService._build_pdf_from_pages([lines]), 'application/pdf'
        if ext in ('.html', '.htm') or field_name == 'attachment':
            if definition:
                return ReportFileService._render_quarterly_report_html(obj, definition).encode('utf-8'), 'text/html; charset=utf-8'
            if periodic_definition:
                return ReportFileService._render_periodic_report_html(obj, periodic_definition).encode('utf-8'), 'text/html; charset=utf-8'

    if model_name == 'authoritydocument' and ext == '.pdf':
        lines = [
            'Republic of the Philippines',
            'CITY GOVERNMENT OF LUCENA',
            'City Social Welfare and Development Office (CSWDO)',
            '',
            obj.title or 'GRANT TO OPERATE',
            f'Document No.: {obj.document_number or "N/A"}',
            f'Center: {obj.cdc.name}',
            f'Address: {obj.cdc.address or obj.cdc.barangay.name}',
            f'Issued On: {obj.issued_on or "N/A"}',
            f'Valid Until: {obj.expires_on or "N/A"}',
            '',
            obj.notes or '',
        ]
        return ReportFileService._build_pdf_from_pages([lines]), 'application/pdf'

    if model_name == 'permitrecord' and ext == '.pdf':
        lines = [
            'CITY GOVERNMENT OF LUCENA — CSWDO',
            'Operating Permit & Inspection Summary',
            '',
            f'Center: {obj.cdc.name}',
            f'Permit Type: {obj.get_permit_type_display()}',
            f'Status: {obj.get_status_display()}',
            f'Issued On: {obj.issued_on or "Pending"}',
            f'Expires On: {obj.expires_on or "N/A"}',
            '',
            obj.notes or '',
        ]
        return ReportFileService._build_pdf_from_pages([lines]), 'application/pdf'

    if model_name == 'curriculumguide' and ext == '.pdf':
        lines = [
            'CITY GOVERNMENT OF LUCENA — CSWDO',
            obj.title,
            f'School Year: {obj.school_year}',
            f'Framework: {obj.learning_framework or "NELF and ELDS"}',
            '',
            obj.description or '',
            f'Weekly Focus: {obj.weekly_focus or ""}',
            f'Activities: {obj.required_activities or ""}',
            f'Materials: {obj.materials_guidance or ""}',
        ]
        return ReportFileService._build_pdf_from_pages([lines]), 'application/pdf'

    if model_name == 'curriculumplan' and ext == '.pdf':
        lines = [
            'CITY GOVERNMENT OF LUCENA — CSWDO',
            obj.curriculum_title or 'Curriculum Implementation Plan',
            f'Center: {obj.cdc.name}',
            f'Period: {obj.implementation_period or obj.school_year}',
            f'Status: {obj.get_status_display()}',
            '',
            f'Daily Schedule: {obj.daily_schedule or ""}',
            f'Evidence Notes: {obj.evidence_notes or ""}',
        ]
        return ReportFileService._build_pdf_from_pages([lines]), 'application/pdf'

    if model_name == 'populationdatasubmission' and field_name == 'data_file':
        payload = obj.data_payload or {}
        rows = payload.get('rows') or payload.get('records') or []
        if rows and isinstance(rows, list) and isinstance(rows[0], dict):
            buf = io.StringIO()
            fieldnames = list(rows[0].keys())
            writer = csv.DictWriter(buf, fieldnames=fieldnames)
            writer.writeheader()
            for row in rows:
                writer.writerow({k: row.get(k, '') for k in fieldnames})
            return buf.getvalue().encode('utf-8'), 'text/csv; charset=utf-8'

    return None, None


@api_view(['GET', 'HEAD'])
@permission_classes([AllowAny])
def private_media(request, path):
    user = request.user
    if not user.is_authenticated:
        token = request.COOKIES.get('media_access')
        if not token:
            raise Http404
        auth = JWTAuthentication()
        try:
            user = auth.get_user(auth.get_validated_token(token))
        except AuthenticationFailed:
            raise Http404
    models = ([apps.get_model('core', 'User')] if path.startswith('profile_pictures/')
              else apps.get_app_config('core').get_models())
    for model in models:
        for field in model._meta.fields:
            if not isinstance(field, FileField):
                continue
            for obj in model.objects.filter(**{field.name: path}):
                if can_read_file(user, obj):
                    stored = getattr(obj, field.name)
                    if model._meta.model_name == 'user' and field.name == 'profile_picture':
                        from core.models import ProfilePicture
                        picture = ProfilePicture.objects.filter(user=obj, name=path).first()
                        if picture is not None:
                            response = HttpResponse(bytes(picture.content), content_type=picture.content_type)
                            response['Cache-Control'] = 'private, no-store'
                            response['X-Content-Type-Options'] = 'nosniff'
                            return response
                    ext = os.path.splitext(path)[1].lower()
                    try:
                        as_attachment = ext not in SAFE_INLINE_EXTENSIONS and ext not in SANDBOXED_HTML_EXTENSIONS
                        response = FileResponse(stored.open('rb'), as_attachment=as_attachment)
                    except (FileNotFoundError, OSError):
                        rebuilt, content_type = _regenerate_ephemeral_file(model._meta.model_name, field.name, obj, ext)
                        if rebuilt is None:
                            raise Http404
                        response = HttpResponse(rebuilt, content_type=content_type)
                        if ext not in SAFE_INLINE_EXTENSIONS and ext not in SANDBOXED_HTML_EXTENSIONS:
                            response['Content-Disposition'] = f'attachment; filename="{os.path.basename(path)}"'
                    response['Cache-Control'] = 'private, no-store'
                    response['X-Content-Type-Options'] = 'nosniff'
                    if ext in SANDBOXED_HTML_EXTENSIONS:
                        response['Content-Security-Policy'] = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:"
                    else:
                        response['Content-Security-Policy'] = "default-src 'none'"
                    return response
    raise Http404
