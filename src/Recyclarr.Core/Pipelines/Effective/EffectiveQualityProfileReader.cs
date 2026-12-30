using Recyclarr.Config.Models;
using Recyclarr.Pipelines.Plan;
using Recyclarr.Pipelines.Plan.Components;

namespace Recyclarr.Pipelines.Effective;

/// <summary>Describes one profile the way <see cref="QualityProfileResolver"/> resolves it.</summary>
internal class EffectiveQualityProfileReader(EffectiveQualitySizesReader sizes)
{
    /// <summary>
    /// Describes a profile. <paramref name="selectors"/> holds one size selector for each way the
    /// service might store sizes, so a single one when its version is known. When they disagree,
    /// the profile's sizes are unknown. <paramref name="groups"/> holds the custom format groups of
    /// each profile by name.
    /// </summary>
    public EffectiveQualityProfile Read(
        ResolvedQualityProfile resolved,
        IReadOnlyList<IQualitySizeSelector> selectors,
        IReadOnlyDictionary<string, IReadOnlyList<EffectiveCustomFormatGroup>> groups
    )
    {
        var profile = resolved.Profile ?? WithoutGuide(resolved.Config);
        var config = profile.Config;
        var guide = profile.GuideResource;

        return new EffectiveQualityProfile
        {
            Name = profile.Name,
            GuideProfile = resolved.Config.TrashId is { } trashId
                ? new GuideProfileReference(trashId, guide?.Name)
                : null,
            SkipReason = resolved.Skip?.ToSkipReason(),
            UpgradeAllowed = new(profile.ManagedUpgradeAllowed, guide?.UpgradeAllowed),
            UpgradeUntilQuality = new(
                NullIfEmpty(profile.ManagedCutoffName),
                NullIfEmpty(guide?.Cutoff)
            ),
            UpgradeUntilScore = new(profile.ManagedCutoffFormatScore, guide?.CutoffFormatScore),
            MinFormatScore = new(profile.ManagedMinFormatScore, guide?.MinFormatScore),
            MinUpgradeFormatScore = new(
                profile.ManagedMinUpgradeFormatScore,
                guide?.MinUpgradeFormatScore
            ),
            ScoreSet = new(NullIfEmpty(config.ScoreSet), NullIfEmpty(guide?.TrashScoreSet)),
            Language = new(config.Language ?? guide?.GuideLanguage, guide?.GuideLanguage),
            Qualities = new(
                NullIfEmpty(config.Qualities),
                guide is null ? null : NullIfEmpty(QualityProfileResolver.GuideQualities(guide))
            ),
            QualitySort = config.QualitySort,
            ResetUnmatchedScores = config.ResetUnmatchedScores,
            QualitySizes = profile.IsManaged ? ReadSizes(profile, selectors) : null,
            Groups = groups.GetValueOrDefault(profile.Name) ?? [],
        };
    }

    private EffectiveProfileSizes? ReadSizes(
        PlannedQualityProfile profile,
        IReadOnlyList<IQualitySizeSelector> selectors
    )
    {
        var selections = selectors.Select(x => x.Select(profile)).Distinct().ToList();
        return selections switch
        {
            [{ Definition: null, Problem: null }] => null,
            [var known] => new KnownProfileSizes(
                known.Definition is { } definition ? sizes.Reference(definition) : null,
                known.Source,
                known.Problem?.ToSkipReason()
            ),
            _ => new UnknownProfileSizes(),
        };
    }

    // Nothing from the guide is known, so the profile shows only what the configuration sets.
    private static PlannedQualityProfile.UserDefined WithoutGuide(QualityProfileConfig config) =>
        new()
        {
            Name = string.IsNullOrEmpty(config.Name) ? config.TrashId ?? "" : config.Name,
            Config = config,
        };

    private static string? NullIfEmpty(string? text) => string.IsNullOrEmpty(text) ? null : text;

    private static IReadOnlyCollection<T>? NullIfEmpty<T>(IReadOnlyCollection<T> items) =>
        items.Count == 0 ? null : items;
}
