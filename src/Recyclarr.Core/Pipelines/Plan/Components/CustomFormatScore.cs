using Recyclarr.Config.Models;
using Recyclarr.ResourceProviders.Domain;

namespace Recyclarr.Pipelines.Plan.Components;

/// <summary>The score a custom format gets in one quality profile.</summary>
internal static class CustomFormatScore
{
    /// <summary>
    /// The score syncs set: the one the configuration assigns, or the guide's. Null when neither
    /// has one, and the profile then leaves the custom format's score alone.
    /// </summary>
    public static int? Resolve(
        AssignScoresToConfig assignment,
        QualityProfileConfig profile,
        CustomFormatResource customFormat
    ) => assignment.Score ?? FromGuide(profile, customFormat);

    /// <summary>
    /// The guide's score in the profile's score set, or its default score when the profile has no
    /// score set or the custom format is not in it.
    /// </summary>
    public static int? FromGuide(QualityProfileConfig profile, CustomFormatResource customFormat) =>
        profile.ScoreSet is not null
        && customFormat.TrashScores.TryGetValue(profile.ScoreSet, out var score)
            ? score
            : customFormat.DefaultScore;
}
