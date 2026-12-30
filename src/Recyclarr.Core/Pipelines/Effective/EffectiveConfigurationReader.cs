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
        var profiles = instance.Entry.Resolve<EffectiveQualityProfileReader>();

        return new EffectiveConfiguration
        {
            DefaultQualitySizes = config.QualityDefinition is { } definition
                ? sizes.Reference(definition)
                : null,
            QualityProfiles =
            [
                .. instance
                    .Entry.Resolve<QualityProfileResolver>()
                    .Resolve()
                    .Select(x => profiles.Read(x, selectors)),
            ],
        };
    }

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
