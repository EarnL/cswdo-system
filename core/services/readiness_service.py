"""Shared current-record readiness indicators for new center report snapshots."""


def current_readiness(cdc):
    # Runtime import avoids model/serializer import cycles.
    from core.serializers.cdc_serializer import CDCSerializer
    serializer = CDCSerializer()
    return {key: getattr(serializer, getter)(cdc)['readiness_score'] for key, getter in [
        ('healthScore', 'get_health_safety_snapshot'), ('curriculumScore', 'get_curriculum_snapshot'),
        ('facilityScore', 'get_physical_environment_snapshot'), ('complianceScore', 'get_compliance_snapshot'),
        ('staffingScore', 'get_staffing_snapshot')]}
