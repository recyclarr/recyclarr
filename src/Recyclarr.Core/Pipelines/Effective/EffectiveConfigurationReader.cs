using Autofac;
using Recyclarr.Compatibility;
using Recyclarr.Config;
using Recyclarr.Config.Models;
using Recyclarr.Pipelines.Plan;
using Recyclarr.Pipelines.Plan.Components;

namespace Recyclarr.Pipelines.Effective;

/// <summary>
/// Reads what syncs use for an instance, without contacting it. Sync planning resolves the same
/// configuration through the same parts, so both always agree.
/// </summary>
/// <remarks>
/// Guide data comes from the scope this reader is resolved in. The caller keeps that data unchanged
/// during a call.
/// </remarks>
public class EffectiveConfigurationReader(InstanceScopeFactory scopes)
{
    /// <summary>
    /// Reads everything the instance syncs. Without a detected service, a profile's sizes are
    /// unknown where they depend on the service's version.
    /// </summary>
    public EffectiveConfiguration Read(IServiceConfiguration config, DetectedService? service)
    {
        using var instance = scopes.Start<ILifetimeScope>(config);
        using var detected = service is null
            ? null
            : instance.Entry.BeginDetectedServiceScope(service);

        IReadOnlyList<IQualitySizeSelector> selectors = detected is null
            ?
            [
                .. instance.Entry.ResolveKeyed<IEnumerable<IQualitySizeSelector>>(
                    config.ServiceType
                ),
            ]
            : [detected.Resolve<IQualitySizeSelector>()];

        var sizes = instance.Entry.Resolve<EffectiveQualitySizesReader>();
        var profileReader = instance.Entry.Resolve<EffectiveQualityProfileReader>();
        var profiles = instance.Entry.Resolve<QualityProfileResolver>().Resolve();
        var customFormats = instance.Entry.Resolve<EffectiveCustomFormatReader>().Read(profiles);

        return new EffectiveConfiguration
        {
            DefaultQualitySizes = config.QualityDefinition is { } definition
                ? sizes.Reference(definition)
                : null,
            QualityProfiles =
            [
                .. profiles
                    .Concat(ProfilesOnlyScored(profiles, customFormats.Formats))
                    .Select(x => profileReader.Read(x, selectors, customFormats.Groups)),
            ],
            CustomFormats = customFormats.Formats,
            DeleteOldCustomFormats = config.DeleteOldCustomFormats,
            Naming = instance.Entry.ResolveKeyed<IEffectiveNamingReader>(config.ServiceType).Read(),
            PropersAndRepacks = config.MediaManagement.PropersAndRepacks,
        };
    }

    // Sync planning adds a profile that only `assign_scores_to` names the same way.
    private static IEnumerable<ResolvedQualityProfile> ProfilesOnlyScored(
        IReadOnlyList<ResolvedQualityProfile> configured,
        IReadOnlyList<EffectiveCustomFormat> customFormats
    ) =>
        customFormats
            .SelectMany(x => x.UsedBy)
            .Select(x => x.Profile)
            .Except(
                configured.Select(x => x.Profile?.Name).OfType<string>(),
                StringComparer.InvariantCultureIgnoreCase
            )
            .Select(PlannedQualityProfile.ScoresOnly)
            .Select(x => new ResolvedQualityProfile(x.Config, x));

    /// <summary>
    /// Reads the values of every set of sizes that <see cref="Read"/> can refer to, whichever
    /// version the service has.
    /// </summary>
    public IReadOnlyList<EffectiveQualitySizes> ReadQualitySizes(IServiceConfiguration config)
    {
        using var instance = scopes.Start<ILifetimeScope>(config);
        var selectors = instance
            .Entry.ResolveKeyed<IEnumerable<IQualitySizeSelector>>(config.ServiceType)
            .ToList();
        var sizes = instance.Entry.Resolve<EffectiveQualitySizesReader>();

        return
        [
            .. instance
                .Entry.Resolve<QualityProfileResolver>()
                .Resolve()
                .Select(x => x.Profile)
                .OfType<PlannedQualityProfile>()
                .SelectMany(x => selectors.Select(selector => selector.Select(x).Definition))
                .Prepend(config.QualityDefinition)
                .OfType<QualityDefinitionConfig>()
                .Select(sizes.Read)
                .DistinctBy(x => x.Id),
        ];
    }
}
