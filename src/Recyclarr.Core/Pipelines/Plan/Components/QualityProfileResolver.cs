using Recyclarr.Config.Models;
using Recyclarr.ResourceProviders.Domain;
using Recyclarr.Sync;

namespace Recyclarr.Pipelines.Plan.Components;

/// <summary>
/// One entry of <c>quality_profiles</c> after guide defaults apply. <see cref="Skip"/> says why
/// syncs leave the entry out, and is null when they use it. <see cref="Profile"/> is null only when
/// the guide does not have the profile the entry names.
/// </summary>
internal sealed record ResolvedQualityProfile(
    QualityProfileConfig Config,
    PlannedQualityProfile? Profile,
    SyncOutcome? Skip = null
);

/// <summary>
/// Applies guide defaults to the profiles listed under <c>quality_profiles</c> and decides which of
/// them syncs use. It returns every entry in configured order, so a caller that shows the
/// configuration can also show the ones syncs skip.
/// </summary>
internal class QualityProfileResolver(
    QualityProfileResourceQuery guide,
    IServiceConfiguration config
)
{
    public IReadOnlyList<ResolvedQualityProfile> Resolve()
    {
        var guideResources = guide
            .Get(config.ServiceType)
            .ToDictionary(r => r.TrashId, StringComparer.OrdinalIgnoreCase);

        var resolved = config.QualityProfiles.Select(x => Resolve(x, guideResources)).ToList();

        // Multiple profiles can share a trash_id as long as they have distinct names. Entries with
        // the same name are all skipped, so the result does not depend on config order, and share
        // one outcome, so it is reported once.
        var duplicates = resolved
            .Select(x => x.Profile?.Name)
            .OfType<string>()
            .GroupBy(x => x, StringComparer.InvariantCultureIgnoreCase)
            .Where(x => x.Count() > 1)
            .ToDictionary(
                x => x.Key,
                x => new DuplicateQualityProfileNameOutcome(x.Key),
                StringComparer.InvariantCultureIgnoreCase
            );

        return
        [
            .. resolved.Select(x =>
                x.Profile is { } profile && duplicates.TryGetValue(profile.Name, out var skip)
                    ? x with
                    {
                        Skip = skip,
                    }
                    : x
            ),
        ];
    }

    private static ResolvedQualityProfile Resolve(
        QualityProfileConfig config,
        Dictionary<string, QualityProfileResource> guideResources
    )
    {
        QualityProfileResource? resource = null;

        if (config.TrashId is not null && !guideResources.TryGetValue(config.TrashId, out resource))
        {
            return new ResolvedQualityProfile(
                config,
                Profile: null,
                new InvalidQualityProfileTrashIdOutcome(config.TrashId)
            );
        }

        // Use guide name if available and config name is empty, otherwise use config name
        var name =
            string.IsNullOrEmpty(config.Name) && resource is not null ? resource.Name : config.Name;

        // Build effective config: inherit qualities and score_set from resource if not specified
        var effectiveConfig = BuildEffectiveConfig(config, resource);

        return new ResolvedQualityProfile(
            config,
            resource is not null
                ? new PlannedQualityProfile.GuideBacked
                {
                    Name = name,
                    Config = effectiveConfig,
                    Resource = resource,
                }
                : new PlannedQualityProfile.UserDefined { Name = name, Config = effectiveConfig }
        );
    }

    private static QualityProfileConfig BuildEffectiveConfig(
        QualityProfileConfig config,
        QualityProfileResource? resource
    )
    {
        var result = config;

        // Inherit score_set from resource if not specified in config
        if (config.ScoreSet is null && !string.IsNullOrEmpty(resource?.TrashScoreSet))
        {
            result = result with { ScoreSet = resource.TrashScoreSet };
        }

        // If config already has qualities, or the resource has none, keep what config has
        if (config.Qualities.Count > 0 || resource?.Items.Count is null or 0)
        {
            return result;
        }

        return result with
        {
            Qualities = GuideQualities(resource),
        };
    }

    /// <summary>The guide profile's qualities in the form configuration writes them.</summary>
    public static IReadOnlyCollection<QualityProfileQualityConfig> GuideQualities(
        QualityProfileResource resource
    ) =>
        [
            .. resource.Items.Select(item => new QualityProfileQualityConfig
            {
                Name = item.Name,
                Enabled = item.Allowed,
                Qualities = item.Items,
            }),
        ];
}
