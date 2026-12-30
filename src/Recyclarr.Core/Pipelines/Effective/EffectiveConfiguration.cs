using Recyclarr.Config.Models;
using Recyclarr.Pipelines.QualityProfile;

namespace Recyclarr.Pipelines.Effective;

/// <summary>
/// What syncs use for one instance: its configuration after guide defaults apply. Entries that
/// syncs skip stay in it, each with its reason, so whoever reads it sees everything configured.
/// </summary>
public sealed record EffectiveConfiguration
{
    /// <summary>The instance's own sizes; null when it sets none.</summary>
    public QualitySizesReference? DefaultQualitySizes { get; init; }

    /// <summary>
    /// The configured profiles in order, then the ones that only receive custom format scores
    /// because <c>assign_scores_to</c> names them. Syncs manage nothing else in those.
    /// </summary>
    public required IReadOnlyList<EffectiveQualityProfile> QualityProfiles { get; init; }

    public required IReadOnlyList<EffectiveCustomFormat> CustomFormats { get; init; }
    public required bool DeleteOldCustomFormats { get; init; }

    /// <summary>Every naming setting the service has, also the ones nothing sets.</summary>
    public required IReadOnlyList<EffectiveNamingSetting> Naming { get; init; }

    /// <summary>Null when nothing sets it.</summary>
    public PropersAndRepacksMode? PropersAndRepacks { get; init; }
}

/// <summary>
/// A setting beside the guide's value for it. <see cref="Value"/> is null when neither
/// configuration nor guide sets it, and syncs then leave it as the service has it.
/// </summary>
public sealed record EffectiveSetting<T>(T? Value, T? GuideValue);

public sealed record EffectiveQualityProfile
{
    /// <summary>
    /// The name syncs give the profile, or its trash ID when the configuration sets no name and the
    /// guide does not have the profile.
    /// </summary>
    public required string Name { get; init; }

    /// <summary>Null for a profile that is not based on the guide.</summary>
    public GuideProfileReference? GuideProfile { get; init; }

    public ConfigurationSkipReason? SkipReason { get; init; }
    public required EffectiveSetting<bool?> UpgradeAllowed { get; init; }
    public required EffectiveSetting<string> UpgradeUntilQuality { get; init; }
    public required EffectiveSetting<int?> UpgradeUntilScore { get; init; }
    public required EffectiveSetting<int?> MinFormatScore { get; init; }
    public required EffectiveSetting<int?> MinUpgradeFormatScore { get; init; }
    public required EffectiveSetting<string> ScoreSet { get; init; }

    /// <summary>
    /// Only Radarr profiles have a language; one configured for a Sonarr profile has no effect.
    /// </summary>
    public required EffectiveSetting<string> Language { get; init; }

    public required EffectiveSetting<
        IReadOnlyCollection<QualityProfileQualityConfig>
    > Qualities { get; init; }

    public required QualitySortAlgorithm QualitySort { get; init; }
    public required ResetUnmatchedScoresConfig ResetUnmatchedScores { get; init; }

    /// <summary>Null when nothing sets sizes for the profile.</summary>
    public EffectiveProfileSizes? QualitySizes { get; init; }

    public required IReadOnlyList<EffectiveCustomFormatGroup> Groups { get; init; }
}

/// <summary><see cref="Name"/> is null when the guide does not have the profile.</summary>
public sealed record GuideProfileReference(string TrashId, string? Name);

/// <summary>
/// Names one entry of the instance's quality sizes. <see cref="Id"/> tells apart entries that share
/// a name, which happens when the configuration changes values of guide sizes.
/// </summary>
public sealed record QualitySizesReference(string Id, string Name);

public closed record EffectiveProfileSizes;

/// <summary>
/// The sizes a profile has. <see cref="Sizes"/> and <see cref="Source"/> are null when syncs use
/// none of the sizes set for it. <see cref="SkipReason"/> names sizes the profile asks for that
/// syncs do not use, which can be the case while it has others.
/// </summary>
public sealed record KnownProfileSizes(
    QualitySizesReference? Sizes,
    QualitySizeSource? Source,
    ConfigurationSkipReason? SkipReason
) : EffectiveProfileSizes;

/// <summary>
/// The service's version decides which of the configured sizes the profile has, and it is not known.
/// </summary>
public sealed record UnknownProfileSizes : EffectiveProfileSizes;

/// <summary>
/// One set of quality sizes that the configuration uses. <see cref="Name"/> is the guide type it is
/// based on. When <see cref="SkipReason"/> is set, syncs use none of it.
/// </summary>
public sealed record EffectiveQualitySizes
{
    public required string Id { get; init; }
    public required string Name { get; init; }
    public decimal? PreferredRatio { get; init; }
    public ConfigurationSkipReason? SkipReason { get; init; }
    public required IReadOnlyList<EffectiveQualitySize> Qualities { get; init; }
}

/// <summary>
/// The sizes of one quality in megabytes per minute, each beside the guide's. A null value is
/// unlimited.
/// </summary>
public sealed record EffectiveQualitySize(
    string Quality,
    EffectiveSetting<decimal?> Min,
    EffectiveSetting<decimal?> Preferred,
    EffectiveSetting<decimal?> Max,
    ConfigurationSkipReason? SkipReason
);
