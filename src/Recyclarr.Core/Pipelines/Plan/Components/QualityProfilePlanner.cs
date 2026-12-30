using Recyclarr.Config.Models;
using Recyclarr.Sync;

namespace Recyclarr.Pipelines.Plan.Components;

internal class QualityProfilePlanner(
    QualityProfileResolver resolver,
    IQualityProfileSizePlanner sizePlanner,
    IQualityProfileLanguagePlanner languagePlanner,
    IServiceConfiguration config,
    ILogger log
) : IPipelinePlanner<PlannedQualityProfiles>
{
    public PlannedQualityProfiles Plan(PlanningContext context)
    {
        log.Debug(
            "Planning quality profiles for {Service} {Instance}: {Count} profiles",
            config.ServiceType,
            config.InstanceName,
            config.QualityProfiles.Count
        );

        foreach (var qp in config.QualityProfiles)
        {
            log.Debug(
                "  Profile {Name}: TrashId={TrashId}, MinUpgradeFormatScore={Score}",
                qp.Name,
                qp.TrashId ?? "(none)",
                qp.MinUpgradeFormatScore
            );
        }

        // Build profile-CF pairs from the CF plan (which includes both config CFs and QP formatItems)
        var profileAndCfs = context
            .Require<PlannedCustomFormats>()
            .Items.SelectMany(cf =>
                cf.AssignScoresTo.Select(scoreConfig => (Profile: scoreConfig, Cf: cf))
            );

        // Start with explicitly defined quality profiles
        var allProfiles = BuildExplicitProfiles(context);
        languagePlanner.Plan(allProfiles.Values, context);

        foreach (var (scoreConfig, cf) in profileAndCfs)
        {
            if (!allProfiles.TryGetValue(scoreConfig.Name, out var profile))
            {
                // Implicitly add profile if only referenced via assign_scores_to
                allProfiles[scoreConfig.Name] = profile = new PlannedQualityProfile.UserDefined
                {
                    Name = scoreConfig.Name,
                    Config = new QualityProfileConfig { Name = scoreConfig.Name },
                    IsManaged = false,
                };
            }

            AddCustomFormatScore(profile, scoreConfig, cf);
        }

        return new PlannedQualityProfiles(sizePlanner.Plan(allProfiles.Values, context));
    }

    private Dictionary<string, PlannedQualityProfile> BuildExplicitProfiles(PlanningContext context)
    {
        var resolved = resolver.Resolve();

        // Profiles skipped for the same reason, such as a shared name, share one outcome object.
        var skips = resolved
            .Select(x => x.Skip)
            .OfType<SyncOutcome>()
            .Distinct<SyncOutcome>(ReferenceEqualityComparer.Instance);
        foreach (var skip in skips)
        {
            context.Add(skip);
        }

        return resolved
            .Where(x => x.Skip is null)
            .Select(x => x.Profile)
            .OfType<PlannedQualityProfile>()
            .ToDictionary(x => x.Name, StringComparer.InvariantCultureIgnoreCase);
    }

    // The custom format planner keeps one assignment per profile name, so each custom format
    // reaches a profile at most once here.
    private static void AddCustomFormatScore(
        PlannedQualityProfile profile,
        AssignScoresToConfig scoreConfig,
        PlannedCustomFormat cf
    )
    {
        if (CustomFormatScore.Resolve(scoreConfig, profile.Config, cf.Resource) is { } score)
        {
            profile.CfScores.Add(new PlannedCfScore(cf, score));
        }
    }
}

/// <summary>
/// Handles quality sizes on planned profiles for the instance's API target: assigns them where
/// sizes live on profiles (Sonarr v5) and reports profile sizes that will be ignored elsewhere.
/// Returns the profiles to plan; outcomes are reported through the context.
/// </summary>
internal interface IQualityProfileSizePlanner
{
    IReadOnlyCollection<PlannedQualityProfile> Plan(
        IReadOnlyCollection<PlannedQualityProfile> profiles,
        PlanningContext context
    );
}
