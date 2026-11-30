from django.contrib.auth import authenticate, password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from . import mfa
from .models import Role, User

# Roles a visitor may pick at sign-up. Privileged roles are only granted by admins.
SELF_SERVE_ROLES = (Role.REGISTERED, Role.STUDENT, Role.PROFESSIONAL)


class UserSerializer(serializers.ModelSerializer):
    mfa_enabled = serializers.SerializerMethodField()
    mfa_required = serializers.SerializerMethodField()
    mfa_verified = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ("id", "username", "email", "role", "mfa_enabled", "mfa_required", "mfa_verified")
        read_only_fields = fields

    def get_mfa_enabled(self, user):
        return mfa.enabled(user)

    def get_mfa_required(self, user):
        return mfa.required_for(user)

    def get_mfa_verified(self, user):
        request = self.context.get("request")
        return bool(request and mfa.session_passed(request))


# Accounts the platform itself uses; nobody may register them (case-insensitive).
RESERVED_USERNAMES = frozenset({"feed-bot", "import-bot"})


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)
    role = serializers.ChoiceField(choices=SELF_SERVE_ROLES, default=Role.REGISTERED)

    class Meta:
        model = User
        fields = ("username", "email", "password", "role")

    def validate_username(self, value):
        if value.strip().lower() in RESERVED_USERNAMES:
            raise serializers.ValidationError("This username is reserved.")
        return value

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return value

    def validate(self, attrs):
        try:
            password_validation.validate_password(
                attrs["password"], User(**{k: v for k, v in attrs.items() if k != "password"})
            )
        except DjangoValidationError as exc:
            # Reported under `password` so the form marks that field, not a general error.
            raise serializers.ValidationError({"password": list(exc.messages)}) from exc
        return attrs

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        user = authenticate(self.context["request"], **attrs)
        if user is None:
            raise serializers.ValidationError("Invalid credentials.")
        attrs["user"] = user
        return attrs
