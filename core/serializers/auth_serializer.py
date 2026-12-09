from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from django.utils import timezone
from django.db import transaction
from uuid import uuid4
import re
from core.models import Barangay, CDC, ProfilePicture

User = get_user_model()

class BarangaySerializer(serializers.ModelSerializer):
    class Meta:
        model = Barangay
        fields = ('id', 'name')


class UserProfileSerializer(serializers.ModelSerializer):
    profile_picture_url = serializers.SerializerMethodField()
    assigned_barangay = serializers.SerializerMethodField()
    
    class Meta:
        model = User
        fields = (  
            'id', 'username', 'first_name', 'last_name', 'email', 'role',
            'profile_picture', 'profile_picture_url', 'bio', 'phone_number', 
            'date_of_birth', 'address', 'emergency_contact_name', 
            'emergency_contact_number', 'department', 'position', 'employee_id',
            'assigned_barangay'
        )
        read_only_fields = ('id', 'username', 'role', 'assigned_barangay')

    def validate_phone_number(self, value):
        value = (value or '').strip()
        if not value:
            raise serializers.ValidationError('Phone number is required.')
        if not re.fullmatch(r'\+?[\d\s()-]+', value) or not 7 <= len(re.sub(r'\D', '', value)) <= 15:
            raise serializers.ValidationError('Enter a valid phone number with 7–15 digits. You may include +, spaces, or hyphens.')
        return value

    def validate_employee_id(self, value):
        value = (value or '').strip()
        if not value:
            raise serializers.ValidationError('Employee ID is required.')
        if not any(character.isalnum() for character in value):
            raise serializers.ValidationError('Enter a valid employee ID containing letters or numbers.')
        return value

    def validate_profile_picture(self, value):
        if value is None:
            return value
        if value.size > 5 * 1024 * 1024:
            raise serializers.ValidationError('Choose a profile picture smaller than 5 MB.')
        if value.image.format not in ('JPEG', 'PNG', 'WEBP', 'GIF'):
            raise serializers.ValidationError('Choose a JPG, PNG, WebP, or GIF image.')
        return value

    def validate(self, attrs):
        # PATCH must also reject an incomplete existing profile, even if the
        # caller omits these fields. Account creation remains unaffected.
        errors = {}
        for name in ('phone_number', 'employee_id'):
            if name not in attrs:
                try:
                    getattr(self, f'validate_{name}')(getattr(self.instance, name, None))
                except serializers.ValidationError as exc:
                    errors[name] = exc.detail
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

    @transaction.atomic
    def update(self, instance, validated_data):
        if 'profile_picture' in validated_data:
            picture = validated_data['profile_picture']
            if picture is None:
                ProfilePicture.objects.filter(user=instance).delete()
            else:
                extension = {'JPEG': 'jpg', 'PNG': 'png', 'WEBP': 'webp', 'GIF': 'gif'}[picture.image.format]
                name = f'profile_pictures/{uuid4().hex}.{extension}'
                picture.seek(0)
                ProfilePicture.objects.update_or_create(user=instance, defaults={
                    'name': name, 'content': picture.read(),
                    'content_type': f'image/{"jpeg" if extension == "jpg" else extension}',
                })
                # Retain the existing URL contract without depending on a disk.
                validated_data['profile_picture'] = name
        return super().update(instance, validated_data)
    
    def get_profile_picture_url(self, obj):
        if obj.profile_picture:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.profile_picture.url)
        return None

    def get_assigned_barangay(self, obj):
        if obj.role == 'barangay' and obj.barangay:
            return obj.barangay.name
        if obj.role != 'cdw':
            return None
        cdc = obj.assigned_cdcs.select_related('barangay').first()
        return cdc.barangay.name if cdc and cdc.barangay else None


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)
    confirm_password = serializers.CharField(write_only=True, min_length=8)
    barangay_id = serializers.IntegerField(required=False, write_only=True)

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'role', 'password', 'confirm_password', 'barangay_id')

    def validate_role(self, value):
        if value == 'admin':
            raise serializers.ValidationError('Main admin accounts cannot be created from the public registration form.')
        return value

    def validate(self, attrs):
        if attrs['password'] != attrs['confirm_password']:
            raise serializers.ValidationError({'confirm_password': 'Passwords do not match.'})

        # For CDW role, barangay_id is required
        if attrs.get('role') == 'cdw' and not attrs.get('barangay_id'):
            raise serializers.ValidationError({'barangay_id': 'Barangay selection is required for CDW role.'})

        return attrs

    def create(self, validated_data):
        barangay_id = validated_data.pop('barangay_id', None)
        validated_data.pop('confirm_password')
        password = validated_data.pop('password')
        user = User(**validated_data)
        user.set_password(password)
        user.save()

        # If CDW and barangay specified, create CDC assignment
        if user.role == 'cdw' and barangay_id:
            try:
                barangay = Barangay.objects.get(id=barangay_id)
                # Create a CDC for this barangay and assign the CDW
                from core.models import CDC
                cdc, created = CDC.objects.get_or_create(
                    barangay=barangay,
                    defaults={'name': f'CDC - {barangay.name}', 'max_capacity': 50, 'current_enrollment': 0, 'latitude': 0, 'longitude': 0}
                )
                cdc.assigned_cdw = user
                cdc.save()
            except Barangay.DoesNotExist:
                raise serializers.ValidationError({'barangay_id': 'Invalid barangay selected.'})

        return user


class UserManagementSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False, min_length=8)
    cdc_id = serializers.IntegerField(write_only=True, required=False, allow_null=True)
    barangay_id = serializers.IntegerField(write_only=True, required=False, allow_null=True)
    assigned_cdc = serializers.SerializerMethodField()
    assigned_barangay = serializers.SerializerMethodField()
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)
    profile_picture_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'email',
            'first_name',
            'last_name',
            'profile_picture_url',
            'role',
            'department',
            'position',
            'office_source',
            'assigned_cdc',
            'assigned_barangay',
            'cdc_id',
            'barangay_id',
            'is_active',
            'last_login',
            'created_by',
            'created_by_username',
            'created_at',
            'updated_at',
            'deactivated_at',
            'password',
        )
        read_only_fields = (
            'id',
            'last_login',
            'created_by',
            'created_by_username',
            'created_at',
            'updated_at',
            'deactivated_at',
        )

    def get_profile_picture_url(self, obj):
        if obj.profile_picture:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.profile_picture.url)
            return obj.profile_picture.url
        return None

    def get_assigned_cdc(self, obj):
        cdcs = list(obj.assigned_cdcs.all())
        cdc = cdcs[0] if cdcs else None
        if not cdc:
            return None
        return {
            'id': cdc.id,
            'name': cdc.name,
            'barangay_name': cdc.barangay.name,
        }

    def get_assigned_barangay(self, obj):
        if obj.barangay:
            return {
                'id': obj.barangay.id,
                'name': obj.barangay.name,
            }
        return None

    def validate_password(self, value):
        if value:
            try:
                validate_password(value, user=self.instance)
            except DjangoValidationError as exc:
                raise serializers.ValidationError(list(exc.messages))
        return value

    def validate(self, attrs):
        role = attrs.get('role', getattr(self.instance, 'role', None))
        cdc_id = attrs.get('cdc_id', None)
        office_source = attrs.get('office_source', getattr(self.instance, 'office_source', None))
        request = self.context.get('request')

        if self.instance is None:
            if not role:
                raise serializers.ValidationError({'role': 'Role is required when creating an account.'})
            if not attrs.get('password'):
                raise serializers.ValidationError({'password': 'Temporary password is required when creating an account.'})

        if (
            self.instance is not None
            and request
            and self.instance == request.user
            and attrs.get('is_active') is False
        ):
            raise serializers.ValidationError({'is_active': 'Administrators cannot deactivate their own account.'})

        if role == 'cdw':
            has_existing_cdc = bool(self.instance and self.instance.assigned_cdcs.exists())
            if not cdc_id and not has_existing_cdc:
                raise serializers.ValidationError({'cdc_id': 'CDC assignment is required for CDW accounts.'})
            if cdc_id:
                try:
                    CDC.objects.get(id=cdc_id)
                except CDC.DoesNotExist as exc:
                    raise serializers.ValidationError({'cdc_id': 'Selected CDC does not exist.'}) from exc

        barangay_id = attrs.get('barangay_id', None)
        if role == 'barangay':
            has_existing_barangay = bool(self.instance and self.instance.barangay_id)
            if not barangay_id and not has_existing_barangay:
                raise serializers.ValidationError({'barangay_id': 'Barangay assignment is required for Barangay Official accounts.'})
            if barangay_id:
                try:
                    Barangay.objects.get(id=barangay_id)
                except Barangay.DoesNotExist as exc:
                    raise serializers.ValidationError({'barangay_id': 'Selected barangay does not exist.'}) from exc

        if role in ['cho', 'planning']:
            attrs['office_source'] = 'cho' if role == 'cho' else 'city_planning'
        elif role == 'barangay':
            attrs['office_source'] = 'barangay'
        else:
            attrs['office_source'] = 'cswdo' if role in ['admin', 'staff'] else None

        return attrs

    @transaction.atomic
    def create(self, validated_data):
        cdc_id = validated_data.pop('cdc_id', None)
        barangay_id = validated_data.pop('barangay_id', None)
        password = validated_data.pop('password', None)
        request = self.context.get('request')
        if request and getattr(request.user, 'is_authenticated', False):
            validated_data['created_by'] = request.user
        if barangay_id and validated_data.get('role') == 'barangay':
            validated_data['barangay_id'] = barangay_id

        user = User(**validated_data)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save()
        self._sync_cdw_assignment(user, cdc_id)
        return user

    @transaction.atomic
    def update(self, instance, validated_data):
        cdc_id = validated_data.pop('cdc_id', None)
        barangay_id = validated_data.pop('barangay_id', None)
        password = validated_data.pop('password', None)
        previous_role = instance.role
        previous_active = instance.is_active

        for field, value in validated_data.items():
            setattr(instance, field, value)
        if instance.role == 'barangay' and barangay_id is not None:
            instance.barangay_id = barangay_id
        elif instance.role != 'barangay':
            instance.barangay = None
        if password:
            instance.set_password(password)
        if previous_active and instance.is_active is False:
            instance.deactivated_at = timezone.now()
        elif not previous_active and instance.is_active is True:
            instance.deactivated_at = None
        instance.save()

        if instance.role == 'cdw':
            self._sync_cdw_assignment(instance, cdc_id)
        elif previous_role == 'cdw' or cdc_id is not None:
            instance.assigned_cdcs.update(assigned_cdw=None)

        return instance

    def _sync_cdw_assignment(self, user, cdc_id):
        if user.role != 'cdw' or not cdc_id:
            return
        user.assigned_cdcs.exclude(id=cdc_id).update(assigned_cdw=None)
        CDC.objects.filter(id=cdc_id).update(assigned_cdw=user)
