namespace Recyclarr.Pipelines.Plan.Components;

/// <summary>
/// Used where quality sizes are global (Sonarr v4, Radarr), so profiles receive no sizes. Only
/// reports the sizes a profile asks for that syncs do not use.
/// </summary>
internal class GlobalQualitySizeProfilePlanner(GlobalQualitySizeSelector selector)
    : IQualityProfileSizePlanner
{
    public IReadOnlyCollection<PlannedQualityProfile> Plan(
        IReadOnlyCollection<PlannedQualityProfile> profiles,
        PlanningContext context
    )
    {
        foreach (var profile in profiles.Where(x => x.IsManaged))
        {
            if (selector.Select(profile).Problem is { } problem)
            {
                context.Add(problem);
            }
        }

        return profiles;
    }
}
