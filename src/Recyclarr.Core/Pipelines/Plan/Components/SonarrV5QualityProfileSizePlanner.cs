using Recyclarr.Config.Models;
using Recyclarr.Sync;

namespace Recyclarr.Pipelines.Plan.Components;

/// <summary>
/// Assigns quality sizes to each profile listed under <c>quality_profiles</c> (PDR-008), from the
/// source <see cref="PerProfileQualitySizeSelector"/> picks. Problems are reported per profile,
/// including problems in the shared instance source.
/// </summary>
internal class SonarrV5QualityProfileSizePlanner(
    QualitySizeResolver resolver,
    PerProfileQualitySizeSelector selector,
    IServiceConfiguration config
) : IQualityProfileSizePlanner
{
    public IReadOnlyCollection<PlannedQualityProfile> Plan(
        IReadOnlyCollection<PlannedQualityProfile> profiles,
        PlanningContext context
    )
    {
        if (config.QualityDefinition is not null && !profiles.Any(x => x.IsManaged))
        {
            context.Add(new QualityDefinitionUnusedOutcome());
        }

        return
        [
            .. profiles.Select(profile =>
                profile.IsManaged ? AssignSizes(profile, context) : profile
            ),
        ];
    }

    private PlannedQualityProfile AssignSizes(
        PlannedQualityProfile profile,
        PlanningContext context
    )
    {
        void Report(SyncOutcome outcome) =>
            context.Add(new QualityProfileSizeOutcome(profile, outcome));

        var selection = selector.Select(profile);
        if (selection.Problem is { } problem)
        {
            Report(problem);
        }

        return selection.Definition is not { } definition
            ? profile
            : profile with
            {
                QualitySizes = resolver.Resolve(definition, Report),
                QualitySizesSource = selection.Source,
            };
    }
}
