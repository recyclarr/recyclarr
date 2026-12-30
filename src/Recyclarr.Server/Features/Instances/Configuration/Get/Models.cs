using System.Text.Json;
using Recyclarr.Config.Models;
using Recyclarr.Pipelines.Effective;
using Recyclarr.Pipelines.QualityProfile;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Sync.Results;

namespace Recyclarr.Server.Features.Instances.Configuration.Get;

internal sealed record GetInstanceConfigurationRequest
{
    /// <summary>The instance name; matching ignores case.</summary>
    public string Name { get; init; } = "";
}

/// <summary>
/// What syncs use for one instance, with guide defaults applied. Entries that syncs skip stay in
/// it with the reason.
/// </summary>
internal sealed record InstanceConfigurationResponse
{
    /// <summary>
    /// The quality sizes that apply to the whole instance. Absent when nothing sets them, and syncs
    /// then leave them alone.
    /// </summary>
    public QualitySizesReferenceResponse? DefaultQualitySizes { get; init; }

    /// <summary>
    /// The configured quality profiles, then the ones that only get custom format scores and have
    /// no other settings.
    /// </summary>
    public required IReadOnlyList<InstanceQualityProfileResponse> QualityProfiles { get; init; }

    public required IReadOnlyList<ConfiguredCustomFormatResponse> CustomFormats { get; init; }

    /// <summary>
    /// Whether syncs delete the custom formats they created once the configuration no longer has
    /// them.
    /// </summary>
    public required bool DeleteOldCustomFormats { get; init; }

    public required InstanceMediaManagementResponse MediaManagement { get; init; }

    public static InstanceConfigurationResponse From(
        EffectiveConfiguration configuration,
        InstanceFailureCategory? serviceFailure
    ) =>
        new()
        {
            DefaultQualitySizes = configuration.DefaultQualitySizes is { } sizes
                ? new QualitySizesReferenceResponse(sizes.Id, sizes.Name)
                : null,
            QualityProfiles =
            [
                .. configuration.QualityProfiles.Select(x =>
                    InstanceQualityProfileResponse.From(x, serviceFailure)
                ),
            ],
            CustomFormats =
            [
                .. configuration.CustomFormats.Select(ConfiguredCustomFormatResponse.From),
            ],
            DeleteOldCustomFormats = configuration.DeleteOldCustomFormats,
            MediaManagement = new InstanceMediaManagementResponse
            {
                PropersAndRepacks = MediaManagementResponseMapper.MapMode(
                    configuration.PropersAndRepacks
                ),
                Naming = [.. configuration.Naming.Select(NamingSettingResponse.From)],
            },
        };
}

/// <summary>
/// Names one entry of the instance's quality sizes list. Entries can share a name, so match them by
/// `id`.
/// </summary>
internal sealed record QualitySizesReferenceResponse(string Id, string Name);

internal sealed record InstanceQualityProfileResponse
{
    /// <summary>
    /// The profile's name in Sonarr or Radarr. For a guide profile that the guide does not have and
    /// the configuration gives no name, its trash ID.
    /// </summary>
    public required string Name { get; init; }

    /// <summary>
    /// The guide profile it is based on; absent when the user defined the profile.
    /// </summary>
    public GuideProfileResponse? GuideProfile { get; init; }

    /// <summary>
    /// Why syncs skip the profile, with the outcome code that sync results give; absent when they
    /// do not. More codes may be added.
    /// </summary>
    public string? SkipReason { get; init; }

    public required ProfileSettingResponse<bool?> UpgradeAllowed { get; init; }

    /// <summary>The quality, or group of qualities, where upgrades stop.</summary>
    public required ProfileSettingResponse<string> UpgradeUntilQuality { get; init; }

    /// <summary>The custom format score where upgrades stop.</summary>
    public required ProfileSettingResponse<int?> UpgradeUntilScore { get; init; }

    /// <summary>The lowest custom format score that a download needs.</summary>
    public required ProfileSettingResponse<int?> MinFormatScore { get; init; }

    /// <summary>The lowest score increase that counts as an upgrade.</summary>
    public required ProfileSettingResponse<int?> MinUpgradeFormatScore { get; init; }

    /// <summary>
    /// The set of guide scores that the profile's custom formats use; without one, they use the
    /// guide's default scores.
    /// </summary>
    public required ProfileSettingResponse<string> ScoreSet { get; init; }

    /// <summary>Only Radarr profiles have one; it has no effect on a Sonarr profile.</summary>
    public required ProfileSettingResponse<string> Language { get; init; }

    /// <summary>The listed qualities, best first.</summary>
    public required ProfileSettingResponse<
        IReadOnlyList<ProfileQualityResponse>
    > Qualities { get; init; }

    /// <summary>
    /// Where syncs put the service's qualities that the list does not have: `top` puts the listed
    /// ones first, `bottom` puts them last.
    /// </summary>
    public required QualitySortAlgorithm QualitySort { get; init; }

    public required ResetUnmatchedScoresResponse ResetUnmatchedScores { get; init; }

    /// <summary>
    /// The sizes of the profile's qualities. Absent when nothing sets them, and syncs then leave
    /// them alone.
    /// </summary>
    public ProfileQualitySizesResponse? QualitySizes { get; init; }

    /// <summary>The custom format groups that the profile uses.</summary>
    public required IReadOnlyList<ProfileGroupResponse> Groups { get; init; }

    public static InstanceQualityProfileResponse From(
        EffectiveQualityProfile profile,
        InstanceFailureCategory? serviceFailure
    ) =>
        new()
        {
            Name = profile.Name,
            GuideProfile = profile.GuideProfile is { } guide
                ? new GuideProfileResponse { TrashId = guide.TrashId, Name = guide.Name }
                : null,
            SkipReason = profile.SkipReason?.ToOutcomeCode(),
            UpgradeAllowed = Setting(profile.UpgradeAllowed),
            UpgradeUntilQuality = Setting(profile.UpgradeUntilQuality),
            UpgradeUntilScore = Setting(profile.UpgradeUntilScore),
            MinFormatScore = Setting(profile.MinFormatScore),
            MinUpgradeFormatScore = Setting(profile.MinUpgradeFormatScore),
            ScoreSet = Setting(profile.ScoreSet),
            Language = Setting(profile.Language),
            Qualities = new ProfileSettingResponse<IReadOnlyList<ProfileQualityResponse>>
            {
                Value = QualitiesOf(profile.Qualities.Value),
                GuideValue = QualitiesOf(profile.Qualities.GuideValue),
            },
            QualitySort = profile.QualitySort,
            ResetUnmatchedScores = new ResetUnmatchedScoresResponse
            {
                Enabled = profile.ResetUnmatchedScores.Enabled,
                Except = [.. profile.ResetUnmatchedScores.Except],
                ExceptPatterns = [.. profile.ResetUnmatchedScores.ExceptPatterns],
            },
            QualitySizes = profile.QualitySizes is { } sizes
                ? ProfileQualitySizesResponse.From(sizes, serviceFailure)
                : null,
            Groups = [.. profile.Groups.Select(ProfileGroupResponse.From)],
        };

    private static ProfileSettingResponse<T> Setting<T>(EffectiveSetting<T> setting) =>
        new() { Value = setting.Value, GuideValue = setting.GuideValue };

    private static IReadOnlyList<ProfileQualityResponse>? QualitiesOf(
        IReadOnlyCollection<QualityProfileQualityConfig>? qualities
    ) => qualities is null ? null : [.. qualities.Select(ProfileQualityResponse.From)];
}

internal sealed record GuideProfileResponse
{
    public required string TrashId { get; init; }

    /// <summary>Absent when the guide does not have the profile.</summary>
    public string? Name { get; init; }
}

/// <summary>A setting that syncs apply, beside the guide's value for it.</summary>
internal sealed record ProfileSettingResponse<T>
{
    /// <summary>
    /// The value that syncs apply. Absent when nothing sets it, and syncs then leave it alone.
    /// </summary>
    public T? Value { get; init; }

    /// <summary>The value of the guide profile; absent when it has none.</summary>
    public T? GuideValue { get; init; }
}

/// <summary>A quality, or a group of qualities that rank the same.</summary>
internal sealed record ProfileQualityResponse
{
    public required string Name { get; init; }
    public required bool Enabled { get; init; }

    /// <summary>The members of a group; empty for a single quality.</summary>
    public required IReadOnlyList<string> Qualities { get; init; }

    public static ProfileQualityResponse From(QualityProfileQualityConfig quality) =>
        new()
        {
            Name = quality.Name,
            Enabled = quality.Enabled,
            Qualities = [.. quality.Qualities],
        };
}

/// <summary>
/// Whether syncs set the score of every custom format that the profile does not use to zero.
/// </summary>
internal sealed record ResetUnmatchedScoresResponse
{
    public required bool Enabled { get; init; }

    /// <summary>Names of custom formats that keep their score.</summary>
    public required IReadOnlyList<string> Except { get; init; }

    /// <summary>
    /// Regular expressions; custom formats whose name matches one keep their score.
    /// </summary>
    public required IReadOnlyList<string> ExceptPatterns { get; init; }
}

/// <summary>Which entry of the instance's quality sizes list a profile uses.</summary>
internal sealed record ProfileQualitySizesResponse
{
    /// <summary>
    /// The entry's `id`; absent when the sizes are unknown or syncs use none of those set for the
    /// profile.
    /// </summary>
    public string? Id { get; init; }

    /// <summary>The entry's `name`; present with `id`.</summary>
    public string? Name { get; init; }

    /// <summary>
    /// What sets them: `profile`, `guideProfile`, or `default` for the instance's own; present with
    /// `id`. More values may be added.
    /// </summary>
    public string? Source { get; init; }

    /// <summary>
    /// Present only when the service's version decides which sizes the profile uses, and the server
    /// could not read the version. Says why it could not.
    /// </summary>
    public InstanceFailureCategory? UnknownReason { get; init; }

    /// <summary>
    /// Why syncs do not use sizes that the profile asks for, with the outcome code that sync
    /// results give. The profile can still have the instance's sizes. More codes may be added.
    /// </summary>
    public string? SkipReason { get; init; }

    public static ProfileQualitySizesResponse From(
        EffectiveProfileSizes sizes,
        InstanceFailureCategory? serviceFailure
    ) =>
        sizes switch
        {
            KnownProfileSizes known => new ProfileQualitySizesResponse
            {
                Id = known.Sizes?.Id,
                Name = known.Sizes?.Name,
                Source = known.Source is { } source ? SourceName(source) : null,
                SkipReason = known.SkipReason?.ToOutcomeCode(),
            },
            UnknownProfileSizes => new ProfileQualitySizesResponse
            {
                UnknownReason = serviceFailure,
            },
        };

    private static string SourceName(QualitySizeSource source) =>
        source switch
        {
            QualitySizeSource.Profile => "profile",
            QualitySizeSource.GuideProfile => "guideProfile",
            QualitySizeSource.Instance => "default",
            _ => throw new ArgumentOutOfRangeException(nameof(source), source, null),
        };
}

/// <summary>A guide custom format group, with all of its members.</summary>
internal sealed record ProfileGroupResponse
{
    public required string TrashId { get; init; }
    public required string Name { get; init; }
    public required IReadOnlyList<ProfileGroupMemberResponse> Members { get; init; }

    public static ProfileGroupResponse From(EffectiveCustomFormatGroup group) =>
        new()
        {
            TrashId = group.TrashId,
            Name = group.Name,
            Members =
            [
                .. group.Members.Select(x => new ProfileGroupMemberResponse
                {
                    TrashId = x.TrashId,
                    Name = x.Name,
                    Required = x.Required,
                    OnByDefault = x.OnByDefault,
                    Included = x.Included,
                }),
            ],
        };
}

internal sealed record ProfileGroupMemberResponse
{
    public required string TrashId { get; init; }
    public required string Name { get; init; }

    /// <summary>Whether it always comes with the group.</summary>
    public required bool Required { get; init; }

    /// <summary>Whether the guide includes it until the configuration excludes it.</summary>
    public required bool OnByDefault { get; init; }

    /// <summary>Whether the profile gets it.</summary>
    public required bool Included { get; init; }
}

internal sealed record ConfiguredCustomFormatResponse
{
    public required string TrashId { get; init; }

    /// <summary>Absent when the guide does not have it.</summary>
    public string? Name { get; init; }

    /// <summary>
    /// Why syncs skip it, with the outcome code that sync results give; absent when they do not.
    /// More codes may be added.
    /// </summary>
    public string? SkipReason { get; init; }

    /// <summary>The profiles that use it. When empty, it syncs without a score.</summary>
    public required IReadOnlyList<CustomFormatProfileResponse> UsedBy { get; init; }

    public static ConfiguredCustomFormatResponse From(EffectiveCustomFormat format) =>
        new()
        {
            TrashId = format.TrashId,
            Name = format.Name,
            SkipReason = format.SkipReason?.ToOutcomeCode(),
            UsedBy =
            [
                .. format.UsedBy.Select(x => new CustomFormatProfileResponse
                {
                    Profile = x.Profile,
                    Score = x.Score,
                    GuideScore = x.GuideScore,
                    Sources = [.. x.Sources.Select(CustomFormatSourceResponse.From)],
                }),
            ],
        };
}

internal sealed record CustomFormatProfileResponse
{
    /// <summary>The name of the profile.</summary>
    public required string Profile { get; init; }

    /// <summary>
    /// The score that syncs set. Absent when neither the configuration nor the guide has one, and
    /// syncs then leave it alone.
    /// </summary>
    public int? Score { get; init; }

    /// <summary>
    /// The guide's score for the profile's score set; absent when the guide has none.
    /// </summary>
    public int? GuideScore { get; init; }

    /// <summary>Every way it gets into the profile.</summary>
    public required IReadOnlyList<CustomFormatSourceResponse> Sources { get; init; }
}

internal sealed record CustomFormatSourceResponse
{
    /// <summary>
    /// `individual` when the configuration names the custom format itself, `group` when a custom
    /// format group brings it, and `guideProfile` when the guide profile does. More values may be
    /// added.
    /// </summary>
    public required string Kind { get; init; }

    /// <summary>The group; present only when `kind` is `group`.</summary>
    public CustomFormatGroupReferenceResponse? Group { get; init; }

    public static CustomFormatSourceResponse From(CustomFormatUseSource source) =>
        source switch
        {
            IndividualSource => new CustomFormatSourceResponse { Kind = "individual" },
            GuideProfileSource => new CustomFormatSourceResponse { Kind = "guideProfile" },
            GroupSource group => new CustomFormatSourceResponse
            {
                Kind = "group",
                Group = new CustomFormatGroupReferenceResponse(group.TrashId, group.Name),
            },
        };
}

internal sealed record CustomFormatGroupReferenceResponse(string TrashId, string Name);

internal sealed record InstanceMediaManagementResponse
{
    /// <summary>Absent when nothing sets it, and syncs then leave it alone.</summary>
    public PropersAndRepacksModeResponse? PropersAndRepacks { get; init; }

    /// <summary>
    /// Every naming setting that the service has, including the ones that nothing sets.
    /// </summary>
    public required IReadOnlyList<NamingSettingResponse> Naming { get; init; }
}

internal sealed record NamingSettingResponse
{
    /// <summary>
    /// The setting, under the name that sync results use, such as `standardMovieFormat`.
    /// </summary>
    public required string Setting { get; init; }

    /// <summary>
    /// The guide's name for the format, or `true` or `false` for a setting that is on or off.
    /// Absent when nothing sets it, and syncs then leave it alone.
    /// </summary>
    public string? Value { get; init; }

    /// <summary>
    /// The format, in the service's naming token syntax; absent when there is no value or it is not
    /// the name of a guide format.
    /// </summary>
    public string? Pattern { get; init; }

    /// <summary>
    /// Why syncs skip the setting, with the outcome code that sync results give; absent when they
    /// do not. More codes may be added.
    /// </summary>
    public string? SkipReason { get; init; }

    public static NamingSettingResponse From(EffectiveNamingSetting setting)
    {
        var name = JsonNamingPolicy.CamelCase.ConvertName(setting.Setting);
        return setting switch
        {
            EffectiveNamingToggle toggle => new NamingSettingResponse
            {
                Setting = name,
                Value = toggle.Value switch
                {
                    true => "true",
                    false => "false",
                    null => null,
                },
            },
            EffectiveNamingFormat format => new NamingSettingResponse
            {
                Setting = name,
                Value = format.Name,
                Pattern = format.Pattern,
                SkipReason = format.SkipReason?.ToOutcomeCode(),
            },
        };
    }
}
