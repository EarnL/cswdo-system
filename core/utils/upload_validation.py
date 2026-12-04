import os
from rest_framework import serializers

ALLOWED_DOCUMENT_EXTENSIONS = {
    '.pdf', '.png', '.jpg', '.jpeg', '.webp',
    '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt',
}
BLOCKED_EXTENSIONS = {
    '.html', '.htm', '.xhtml', '.svg', '.svgz',
    '.js', '.mjs', '.cjs', '.php', '.py', '.sh', '.bat', '.exe', '.dll',
}
MAX_UPLOAD_SIZE_BYTES = 15 * 1024 * 1024  # 15 MB


def validate_safe_upload(file_obj, allowed_extensions=ALLOWED_DOCUMENT_EXTENSIONS, max_bytes=MAX_UPLOAD_SIZE_BYTES):
    if not file_obj:
        return file_obj
    name = getattr(file_obj, 'name', '') or ''
    ext = os.path.splitext(name)[1].lower()
    if ext in BLOCKED_EXTENSIONS or (allowed_extensions and ext not in allowed_extensions):
        allowed_list = ', '.join(sorted(allowed_extensions))
        raise serializers.ValidationError(
            f'Unsupported file type "{ext or "unknown"}". Allowed formats: {allowed_list}.'
        )
    size = getattr(file_obj, 'size', None)
    if size is not None and size > max_bytes:
        limit_mb = max_bytes // (1024 * 1024)
        raise serializers.ValidationError(f'File size exceeds the {limit_mb} MB upload limit.')
    return file_obj
