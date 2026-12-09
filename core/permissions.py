from rest_framework.permissions import BasePermission, SAFE_METHODS


KNOWN_ROLES = ('admin', 'staff', 'cdw', 'barangay', 'cho', 'planning', 'city_planning')


def _effective_role(user):
    if not user or not user.is_authenticated:
        return None
    if user.role in KNOWN_ROLES:
        return user.role
    if user.is_superuser:
        return 'admin'
    return None


class IsCSWDOManager(BasePermission):
    def has_permission(self, request, view):
        return _effective_role(request.user) in ('admin', 'staff')


class AuthenticatedReadManagerWrite(IsCSWDOManager):
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return _effective_role(request.user) is not None
        return super().has_permission(request, view)


class PlanningReadOnlyAuthenticated(BasePermission):
    """Authenticated access for known office roles, with City Planning and Barangay restricted to monitoring reads."""

    message = 'This account has view-only access to this information.'

    def has_permission(self, request, view):
        role = _effective_role(request.user)
        if role is None:
            return False
        if role in ('planning', 'city_planning', 'barangay'):
            return request.method in SAFE_METHODS
        return True


class OfficeAnalyticsPermission(PlanningReadOnlyAuthenticated):
    """City-wide internal analysis is not part of the assigned-center or barangay portal."""
    def has_permission(self, request, view):
        return super().has_permission(request, view) and _effective_role(request.user) not in ('cdw', 'barangay')


class CSWDOPlanningAnalyticsPermission(PlanningReadOnlyAuthenticated):
    """CSWDO and City Planning monitoring analytics (excludes CDW and CHO)."""
    def has_permission(self, request, view):
        return super().has_permission(request, view) and _effective_role(request.user) in (
            'admin', 'staff', 'planning', 'city_planning',
        )


class OperationalRecordPermission(PlanningReadOnlyAuthenticated):
    """Known office roles only; Planning may monitor but cannot modify care records."""

    def has_permission(self, request, view):
        return super().has_permission(request, view) and _effective_role(request.user) in KNOWN_ROLES


class ChildReportPermission(OperationalRecordPermission):
    """Detailed child, health, assessment, and report workspaces are CSWDO/CDW only."""

    def has_permission(self, request, view):
        return super().has_permission(request, view) and _effective_role(request.user) in ('admin', 'staff', 'cdw')
