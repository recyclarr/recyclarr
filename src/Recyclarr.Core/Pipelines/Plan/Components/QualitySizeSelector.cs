using Recyclarr.Common.Extensions;
using Recyclarr.Config.Models;
using Recyclarr.Pipelines.QualityProfile;
using Recyclarr.ResourceProviders.Domain;
using Recyclarr.Sync;

namespace Recyclarr.Pipelines.Plan.Components;

/// <summary>
/// The sizes that apply to one profile, before their values are resolved. <see cref="Definition"/>
/// and <see cref="Source"/> are both null when nothing sets sizes for the profile.
/// <see cref="Problem"/> names sizes the profile asks for that syncs do not use.
/// </summary>
internal sealed record QualitySizeSelection(
    QualityDefinitionConfig? Definition,
    QualitySizeSource? Source,
    SyncOutcome? Problem = null
);

/// <summary>
/// Decides where the sizes of a profile listed under <c>quality_profiles</c> come from. Whether a
/// service version stores sizes per profile decides the answer, so DI selects the implementation
/// (PDR-008, ADR-023).
/// </summary>
internal interface IQualitySizeSelector
{
    QualitySizeSelection Select(PlannedQualityProfile profile);
}

/// <summary>
/// Used where quality sizes are global (Sonarr v4, Radarr): every profile has the instance's
/// <c>quality_definition</c>. A profile's own YAML <c>quality_definition</c> is a problem; guide
/// references are ignored silently because users cannot change guide data (PDR-008).
/// </summary>
internal class GlobalQualitySizeSelector(IServiceConfiguration config) : IQualitySizeSelector
{
    public QualitySizeSelection Select(PlannedQualityProfile profile) =>
        new(
            config.QualityDefinition,
            config.QualityDefinition is null ? null : QualitySizeSource.Instance,
            profile.Config.QualityDefinition is null
                ? null
                : new ProfileQualityDefinitionIgnoredOutcome(profile)
        );
}

/// <summary>
/// Used where quality sizes are per quality profile (Sonarr v5). The first available source wins:
/// the profile's YAML <c>quality_definition</c>, then the guide profile's
/// <c>trash_quality_definition</c> reference, then the instance <c>quality_definition</c>. A guide
/// reference that cannot be followed leaves the profile without sizes (PDR-008).
/// </summary>
internal class PerProfileQualitySizeSelector(
    QualitySizeResourceQuery guide,
    IServiceConfiguration config
) : IQualitySizeSelector
{
    public QualitySizeSelection Select(PlannedQualityProfile profile)
    {
        if (profile.Config.QualityDefinition is { } yaml)
        {
            return new QualitySizeSelection(yaml, QualitySizeSource.Profile);
        }

        var guideReference = profile.GuideResource?.TrashQualityDefinition;
        if (guideReference is null || guideReference.Count == 0)
        {
            return new QualitySizeSelection(
                config.QualityDefinition,
                config.QualityDefinition is null ? null : QualitySizeSource.Instance
            );
        }

        if (guideReference.Count > 1)
        {
            return Unusable(
                new AmbiguousGuideQualityDefinitionOutcome(guideReference.Keys.ToList())
            );
        }

        var (label, guideTrashId) = guideReference.First();
        var guideSizes = guide
            .Get(config.ServiceType)
            .LastOrDefault(x => x.TrashId.EqualsIgnoreCase(guideTrashId));

        return guideSizes is null
            ? Unusable(new GuideQualityDefinitionNotFoundOutcome(label, guideTrashId))
            : new QualitySizeSelection(
                new QualityDefinitionConfig { Type = guideSizes.Type },
                QualitySizeSource.GuideProfile
            );
    }

    private static QualitySizeSelection Unusable(SyncOutcome problem) =>
        new(Definition: null, Source: null, problem);
}
