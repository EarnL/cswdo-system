from django.conf import settings
from django.db import models
from django.utils import timezone
from .cdc import CDC
from .child import Child


class ChildAttendance(models.Model):
    STATUS_PRESENT = 'present'
    STATUS_ABSENT = 'absent'
    STATUS_EXCUSED = 'excused'
    STATUS_CHOICES = [
        (STATUS_PRESENT, 'Present'),
        (STATUS_ABSENT, 'Absent'),
        (STATUS_EXCUSED, 'Excused'),
    ]

    child = models.ForeignKey(Child, on_delete=models.CASCADE, related_name='attendance_records')
    cdc = models.ForeignKey(CDC, on_delete=models.CASCADE, related_name='attendance_records')
    date = models.DateField(default=timezone.localdate)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default=STATUS_PRESENT)
    remarks = models.CharField(max_length=255, blank=True, default='')
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='recorded_attendances',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('child', 'date')
        ordering = ['-date', 'child__last_name', 'child__first_name']
        indexes = [
            models.Index(fields=['cdc', 'date']),
            models.Index(fields=['child', 'date']),
        ]

    def __str__(self):
        return f'{self.child} - {self.date} ({self.status})'
