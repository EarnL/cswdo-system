from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.db import models

from .barangay import Barangay


def cdc_registration_storage():
    return FileSystemStorage(location=settings.PRIVATE_MEDIA_ROOT)


ESSENTIAL_ELEMENTS_TEMPLATE = [
    # A. Center Environment
    {
        'id': 'e1',
        'group': 'A. Center Environment',
        'label': 'Does the Center have a safe and healthy learning environment?',
    },
    {
        'id': 'e2',
        'group': 'A. Center Environment',
        'label': 'Does the Center promote a child-friendly environment?',
    },
    {
        'id': 'e3',
        'group': 'A. Center Environment',
        'label': 'Does the Center protect the children from abuse and neglect?',
    },
    {
        'id': 'e4',
        'group': 'A. Center Environment',
        'label': 'Is the Center accessible to all children in the community?',
    },
    # B. Clientele / Children Served
    {
        'id': 'e5',
        'group': 'B. Clientele / Children Served',
        'label': 'Does the Center have the list of names of children ages one (1) to four (4) years living in the community?',
    },
    {
        'id': 'e6',
        'group': 'B. Clientele / Children Served',
        'label': 'Are the parents/guardians aware of the location and the services provided by the Center?',
    },
    # C. Child Development Teacher/Worker and Other Staff
    {
        'id': 'e7',
        'group': 'C. Child Development Teacher/Worker & Other Staff',
        'label': 'Is there an available Child Development Teacher/Worker in the Center?',
    },
    {
        'id': 'e8',
        'group': 'C. Child Development Teacher/Worker & Other Staff',
        'label': 'Does the Barangay Nutrition Scholar (BNS) provide assistance to the Child Development Teacher/Worker?',
    },
    {
        'id': 'e9',
        'group': 'C. Child Development Teacher/Worker & Other Staff',
        'label': 'Does the City/Municipal/Barangay Health Worker (BHW) provide assistance to the Child Development Teacher/Worker?',
    },
    {
        'id': 'e10',
        'group': 'C. Child Development Teacher/Worker & Other Staff',
        'label': 'Are there parents/volunteers assisting in the Center?',
    },
]


PRIVATE_PERMIT_ELEMENTS_TEMPLATE = [
    {
        'id': 'p1',
        'group': 'Private CDC Building & Safety Compliance (Appendix C)',
        'label': 'Do outdoor and classroom environments ensure access for children and adults with special needs (ramps/railings, BP 344)?',
    },
    {
        'id': 'p2',
        'group': 'Private CDC Building & Safety Compliance (Appendix C)',
        'label': 'Does the CDC/LC meet current state and local building codes and safety requirements?',
    },
    {
        'id': 'p3',
        'group': 'Private CDC Building & Safety Compliance (Appendix C)',
        'label': 'Are the windows and doors constructed to prevent injury to children?',
    },
    {
        'id': 'p4',
        'group': 'Private CDC Building & Safety Compliance (Appendix C)',
        'label': 'Can the entry and exit doors be opened inward and outward without swinging dangerously?',
    },
    {
        'id': 'p5',
        'group': 'Private CDC Building & Safety Compliance (Appendix C)',
        'label': 'Does the CDC/LC promote a child-friendly environment?',
    },
]


class CDCRegistrationRequest(models.Model):
    """
    ECCD Council Appendix A (Registration Form) & Appendix B/C (Essential Elements / Permit)
    submitted by Barangay Officials (Public CDCs) for CSWDO Staff verification and Admin approval.
    """

    CDC_TYPE_CHOICES = [
        ('public', 'Public CDC (LGU/Barangay Initiated)'),
        ('private', 'Private CDC / Learning Center'),
    ]

    PUBLIC_SUBTYPE_CHOICES = [
        ('barangay', 'City / Municipal / Barangay Initiated'),
        ('workplace', 'Office / Workplace Initiated (NGA / GOCC)'),
    ]

    PRIVATE_SUBTYPE_CHOICES = [
        ('church', 'Church-Based'),
        ('ngo', 'NGO / Foundation Initiated'),
        ('community', 'Community-Based'),
    ]

    STATUS_CHOICES = [
        ('pending_review', 'Pending CSWDO Staff Review'),
        ('needs_revision', 'Returned for Revision'),
        ('verified_by_staff', 'Verified — Awaiting Admin Approval'),
        ('approved', 'Approved & Registered'),
        ('rejected', 'Rejected'),
    ]

    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='cdc_registration_requests',
    )
    barangay = models.ForeignKey(
        Barangay,
        on_delete=models.CASCADE,
        related_name='cdc_registration_requests',
    )

    # Appendix A — Core Registration Fields
    cdc_name = models.CharField(max_length=150)
    cdc_type = models.CharField(max_length=20, choices=CDC_TYPE_CHOICES, default='public')
    public_subtype = models.CharField(max_length=20, choices=PUBLIC_SUBTYPE_CHOICES, blank=True, default='barangay')
    private_subtype = models.CharField(max_length=20, choices=PRIVATE_SUBTYPE_CHOICES, blank=True, default='')
    address = models.TextField()
    establishment_date = models.DateField(null=True, blank=True)
    programs_offered = models.JSONField(default=list, blank=True)
    barangay_captain_name = models.CharField(max_length=120, blank=True, default='')
    proposed_cdw_name = models.CharField(max_length=120, blank=True, default='')
    proposed_cdw_email = models.EmailField(blank=True, default='')
    contact_person = models.CharField(max_length=120, blank=True, default='')
    contact_number = models.CharField(max_length=30, blank=True, default='')
    email = models.EmailField(blank=True, default='')

    # Operational & Facility Details
    operating_days = models.CharField(max_length=100, blank=True, default='Monday - Friday')
    operating_hours = models.CharField(max_length=80, blank=True, default='8:00 AM - 12:00 PM')
    building_type = models.CharField(max_length=30, blank=True, default='barangay')
    total_area = models.FloatField(null=True, blank=True)
    max_capacity = models.IntegerField(default=30)
    capacity_per_session = models.IntegerField(default=30)
    sessions_per_day = models.IntegerField(default=1)
    has_water_supply = models.BooleanField(default=True)
    has_sanitation = models.BooleanField(default=True)
    has_electricity = models.BooleanField(default=True)
    latitude = models.FloatField(default=13.9372)
    longitude = models.FloatField(default=121.6172)

    # Appendix B (10-item Public Essential Elements) / Appendix C (Private 5-item)
    essential_elements = models.JSONField(default=dict, blank=True)

    # Supporting Proof Files
    endorsement_file = models.FileField(
        storage=cdc_registration_storage,
        upload_to='cdc_registrations/%Y/%m/',
        blank=True,
    )
    facility_photo = models.FileField(
        storage=cdc_registration_storage,
        upload_to='cdc_registrations/%Y/%m/',
        blank=True,
    )
    additional_document = models.FileField(
        storage=cdc_registration_storage,
        upload_to='cdc_registrations/%Y/%m/',
        blank=True,
    )

    # Workflow & Audit Trail
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='pending_review')
    barangay_remarks = models.TextField(blank=True, default='')
    staff_reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='reviewed_cdc_registrations',
    )
    staff_remarks = models.TextField(blank=True, default='')
    staff_reviewed_at = models.DateTimeField(null=True, blank=True)

    admin_approver = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='approved_cdc_registrations',
    )
    admin_remarks = models.TextField(blank=True, default='')
    final_decision_at = models.DateTimeField(null=True, blank=True)

    approved_cdc = models.OneToOneField(
        'CDC',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='registration_request',
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'REG-REQ-{self.id or 0:04d} · {self.cdc_name} ({self.barangay.name})'
