using System.Reflection;
using Recyclarr.Server.Features.Sync.GetResults;
using static Recyclarr.Server.Features.Sync.GetResults.OutcomeSeverity;

namespace Recyclarr.Server.Sync.Results;

/// <summary>
/// An outcome code as published in the API: its wire value, what it means, the severity and
/// blocking flag every outcome with this code carries, and the type of its data.
/// </summary>
/// <remarks>
/// A published code is a contract. Adding a code is additive; removing one, or renaming a field of
/// its data, needs a new API version (ADR-016). The OpenAPI document lists every code with its
/// <see cref="Description"/> under the envelope's <c>code</c> property, so clients learn the cases
/// to handle without a closed enum.
/// </remarks>
internal interface IOutcomeCode
{
    string Value { get; }

    /// <summary>One sentence in English that says when a client receives the code.</summary>
    string Description { get; }

    Type? DataType { get; }
}

/// <summary>A code whose outcomes carry no data.</summary>
internal sealed record OutcomeCode(
    string Value,
    string Description,
    OutcomeSeverity Severity,
    bool Blocking = false
) : IOutcomeCode
{
    public Type? DataType => null;

    public OutcomeResponse Create(string message, OutcomeSubjectResponse? subject = null) =>
        new()
        {
            Code = Value,
            Severity = Severity,
            Blocking = Blocking,
            Message = message,
            Subject = subject,
        };
}

/// <summary>A code whose outcomes always carry data of type <typeparamref name="TData"/>.</summary>
internal sealed record OutcomeCode<TData>(
    string Value,
    string Description,
    OutcomeSeverity Severity,
    bool Blocking = false
) : IOutcomeCode
    where TData : class
{
    public Type? DataType => typeof(TData);

    public OutcomeResponse Create(string message, OutcomeSubjectResponse? subject, TData data) =>
        new()
        {
            Code = Value,
            Severity = Severity,
            Blocking = Blocking,
            Message = message,
            Subject = subject,
            Data = data,
        };
}

/// <summary>
/// Every outcome code the API publishes. The OpenAPI document reads the public static fields of
/// this class to map codes to data schemas, so each code must be declared here.
/// </summary>
/// <remarks>
/// Wire values are string literals on purpose, not derived from field names with <c>nameof</c>.
/// A derived value would let a C# rename silently change the published code and break clients;
/// a literal makes a wire change an explicit edit.
/// </remarks>
internal static class OutcomeCodes
{
    // Planning: configuration problems found before any pipeline runs.
    public static readonly OutcomeCode CustomFormatReferenceMismatch = new(
        "customFormatReferenceMismatch",
        "The configuration names a custom format trash ID that the guide does not have.",
        Error,
        Blocking: true
    );

    public static readonly OutcomeCode CustomFormatGroupReferenceMismatch = new(
        "customFormatGroupReferenceMismatch",
        "The configuration names a custom format group trash ID that the guide does not have.",
        Error,
        Blocking: true
    );

    public static readonly OutcomeCode CustomFormatGroupSkipReferenceMismatch = new(
        "customFormatGroupSkipReferenceMismatch",
        "An ID in `custom_format_groups.skip` matches no custom format group.",
        Error,
        Blocking: true
    );

    public static readonly OutcomeCode<CustomFormatGroupMemberOutcomeData> CustomFormatGroupSelectReferenceMismatch =
        new(
            "customFormatGroupSelectReferenceMismatch",
            "A group's `select` names a custom format that the group does not contain.",
            Error,
            Blocking: true
        );

    public static readonly OutcomeCode<CustomFormatGroupMemberOutcomeData> CustomFormatGroupExcludeReferenceMismatch =
        new(
            "customFormatGroupExcludeReferenceMismatch",
            "A group's `exclude` names a custom format that the group does not contain.",
            Error,
            Blocking: true
        );

    public static readonly OutcomeCode<QualityProfileReferenceOutcomeData> CustomFormatGroupQualityProfileReferenceMismatch =
        new(
            "customFormatGroupQualityProfileReferenceMismatch",
            "A group assigns scores to a quality profile trash ID that the guide does not have.",
            Error,
            Blocking: true
        );

    public static readonly OutcomeCode<ProfileNamesOutcomeData> CustomFormatQualityProfileReferenceAmbiguous =
        new(
            "customFormatQualityProfileReferenceAmbiguous",
            "A quality profile trash ID matches more than one configured profile; `name` must "
                + "choose one.",
            Error,
            Blocking: true
        );

    public static readonly OutcomeCode<QualityProfileReferenceAmbiguousOutcomeData> CustomFormatGroupQualityProfileReferenceAmbiguous =
        new(
            "customFormatGroupQualityProfileReferenceAmbiguous",
            "A group assigns scores to a quality profile trash ID that matches more than one "
                + "configured profile; `name` must choose one.",
            Error,
            Blocking: true
        );

    public static readonly OutcomeCode<CustomFormatGroupMemberOutcomeData> CustomFormatGroupRequiredItemSelected =
        new(
            "customFormatGroupRequiredItemSelected",
            "A group's `select` names a required custom format, which the group always includes.",
            Info
        );

    public static readonly OutcomeCode<CustomFormatGroupMemberOutcomeData> CustomFormatGroupDefaultItemSelected =
        new(
            "customFormatGroupDefaultItemSelected",
            "A group's `select` names a default custom format, which the group already includes.",
            Info
        );

    public static readonly OutcomeCode<CustomFormatGroupMemberOutcomeData> CustomFormatGroupRequiredItemExcluded =
        new(
            "customFormatGroupRequiredItemExcluded",
            "A group's `exclude` names a required custom format, which has no effect.",
            Warning
        );

    public static readonly OutcomeCode<CustomFormatGroupMemberOutcomeData> CustomFormatGroupNonDefaultItemExcluded =
        new(
            "customFormatGroupNonDefaultItemExcluded",
            "A group's `exclude` names a non-default custom format, which has no effect unless "
                + "`select_all` is set.",
            Warning
        );

    // Custom formats
    public static readonly OutcomeCode CustomFormatGroupIncompatible = new(
        "customFormatGroupIncompatible",
        "A custom format group was skipped because no configured quality profile is in its "
            + "compatibility list.",
        Warning
    );

    public static readonly OutcomeCode CustomFormatGroupEmpty = new(
        "customFormatGroupEmpty",
        "A custom format group was skipped because it has no custom formats after opt-in "
            + "selection.",
        Warning
    );

    public static readonly OutcomeCode<CustomFormatDuplicateNameOutcomeData> CustomFormatDuplicateName =
        new(
            "customFormatDuplicateName",
            "More than one trash ID uses the same custom format name, so none of them sync.",
            Error
        );

    public static readonly OutcomeCode<ServiceIdOutcomeData> CustomFormatAdopted = new(
        "customFormatAdopted",
        "A custom format that already existed in the service is now managed by Recyclarr.",
        Info
    );

    public static readonly OutcomeCode<ServiceMatchesOutcomeData> CustomFormatAmbiguousMatch = new(
        "customFormatAmbiguousMatch",
        "A custom format cannot sync because more than one service format matches its name.",
        Error
    );

    public static readonly OutcomeCode<CustomFormatStateConflictOutcomeData> CustomFormatStateConflict =
        new(
            "customFormatStateConflict",
            "A custom format cannot sync because another managed format already uses its "
                + "service ID.",
            Error
        );

    public static readonly OutcomeCode CustomFormatCreateRejected = new(
        "customFormatCreateRejected",
        "The service rejected the creation of a custom format.",
        Error
    );

    public static readonly OutcomeCode CustomFormatUpdateRejected = new(
        "customFormatUpdateRejected",
        "The service rejected the update of a custom format.",
        Error
    );

    public static readonly OutcomeCode CustomFormatDeleteRejected = new(
        "customFormatDeleteRejected",
        "The service rejected the deletion of a custom format.",
        Error
    );

    // Quality profiles
    public static readonly OutcomeCode QualityProfileReferenceMismatch = new(
        "qualityProfileReferenceMismatch",
        "The configuration names a quality profile trash ID that the guide does not have.",
        Error
    );

    public static readonly OutcomeCode QualityProfileDuplicateName = new(
        "qualityProfileDuplicateName",
        "More than one configured quality profile has the same name.",
        Error
    );

    public static readonly OutcomeCode QualityProfileNotFound = new(
        "qualityProfileNotFound",
        "A quality profile does not exist in the service, and the configuration cannot create "
            + "it because it is not under `quality_profiles`.",
        Error
    );

    public static readonly OutcomeCode<ServiceIdOutcomeData> QualityProfileAdopted = new(
        "qualityProfileAdopted",
        "A quality profile that already existed in the service is now managed by Recyclarr.",
        Info
    );

    public static readonly OutcomeCode<MinimumScoreOutcomeData> QualityProfileMinimumScoreUnsatisfied =
        new(
            "qualityProfileMinimumScoreUnsatisfied",
            "A quality profile's minimum custom format score is higher than any release can "
                + "reach.",
            Error
        );

    public static readonly OutcomeCode<QualityNameOutcomeData> QualityProfileInvalidCutoff = new(
        "qualityProfileInvalidCutoff",
        "A quality profile's `until_quality` names one of its `qualities` that the service does "
            + "not have.",
        Error
    );

    public static readonly OutcomeCode<QualityNameOutcomeData> QualityProfileUnavailableCutoff =
        new(
            "qualityProfileUnavailableCutoff",
            "A quality profile's `until_quality` names no enabled top-level quality or group in "
                + "the profile, including a name that matches no quality.",
            Error
        );

    public static readonly OutcomeCode QualityProfileQualitiesRequired = new(
        "qualityProfileQualitiesRequired",
        "A quality profile that Recyclarr must create has no `qualities`.",
        Error
    );

    public static readonly OutcomeCode<QualityNamesOutcomeData> QualityProfileQualityReferenceMismatch =
        new(
            "qualityProfileQualityReferenceMismatch",
            "A quality profile names qualities that the service does not have.",
            Error
        );

    public static readonly OutcomeCode<ResetScoreReferencesOutcomeData> QualityProfileResetScoreReferenceMismatch =
        new(
            "qualityProfileResetScoreReferenceMismatch",
            "A quality profile's `reset_unmatched_scores` names custom formats or patterns that "
                + "match nothing.",
            Error
        );

    public static readonly OutcomeCode<RenameBlockedOutcomeData> QualityProfileRenameBlocked = new(
        "qualityProfileRenameBlocked",
        "A quality profile cannot be renamed because the service has another profile with the "
            + "new name.",
        Error
    );

    public static readonly OutcomeCode<ServiceMatchesOutcomeData> QualityProfileAmbiguousMatch =
        new(
            "qualityProfileAmbiguousMatch",
            "A quality profile cannot sync because more than one service profile matches its "
                + "name.",
            Error
        );

    public static readonly OutcomeCode QualityProfileCreateRejected = new(
        "qualityProfileCreateRejected",
        "The service rejected the creation of a quality profile.",
        Error
    );

    public static readonly OutcomeCode QualityProfileUpdateRejected = new(
        "qualityProfileUpdateRejected",
        "The service rejected the update of a quality profile.",
        Error
    );

    public static readonly OutcomeCode QualityProfileQualityDefinitionIgnored = new(
        "qualityProfileQualityDefinitionIgnored",
        "A quality profile's `quality_definition` is ignored because this service version does "
            + "not store quality sizes per profile.",
        Warning
    );

    public static readonly OutcomeCode<LanguageOutcomeData> QualityProfileLanguageReferenceMismatch =
        new(
            "qualityProfileLanguageReferenceMismatch",
            "A quality profile's `language` names a language that the service does not offer.",
            Error
        );

    public static readonly OutcomeCode QualityProfileLanguageIgnored = new(
        "qualityProfileLanguageIgnored",
        "A quality profile's `language` is ignored because this service's profiles have no "
            + "language.",
        Warning
    );

    public static readonly OutcomeCode QualityProfileQualityDefinitionUnused = new(
        "qualityProfileQualityDefinitionUnused",
        "`quality_definition` has no effect because this service version stores sizes per "
            + "profile and no quality profiles are configured.",
        Warning
    );

    // Quality sizes, reported by the quality size pipeline and, on services that store sizes per
    // quality profile, under each affected quality profile.
    public static readonly OutcomeCode<QualityDefinitionTypeOutcomeData> QualitySizeDefinitionReferenceMismatch =
        new(
            "qualitySizeDefinitionReferenceMismatch",
            "The configured quality definition type does not exist in the guide.",
            Error
        );

    public static readonly OutcomeCode<QualitySizeReferenceOutcomeData> QualitySizeReferenceMismatch =
        new(
            "qualitySizeReferenceMismatch",
            "A configured quality does not exist in the guide for the quality definition type.",
            Error
        );

    public static readonly OutcomeCode<QualityNameOutcomeData> QualitySizeServiceQualityNotFound =
        new(
            "qualitySizeServiceQualityNotFound",
            "The service has no quality with this name, so its size is not set.",
            Warning
        );

    public static readonly OutcomeCode<PreferredRatioClampedOutcomeData> QualitySizePreferredRatioClamped =
        new(
            "qualitySizePreferredRatioClamped",
            "`preferred_ratio` is outside 0.0 to 1.0, so the nearest limit was used.",
            Warning
        );

    public static readonly OutcomeCode<MinimumComparisonOutcomeData> QualitySizeMinimumGreaterThanPreferred =
        new(
            "qualitySizeMinimumGreaterThanPreferred",
            "A quality's minimum size is greater than its preferred size.",
            Error
        );

    public static readonly OutcomeCode<MaximumComparisonOutcomeData> QualitySizeUnlimitedPreferredGreaterThanMaximum =
        new(
            "qualitySizeUnlimitedPreferredGreaterThanMaximum",
            "A quality's preferred size is unlimited but its maximum size is limited.",
            Error
        );

    public static readonly OutcomeCode<MaximumComparisonOutcomeData> QualitySizePreferredGreaterThanMaximum =
        new(
            "qualitySizePreferredGreaterThanMaximum",
            "A quality's preferred size is greater than its maximum size.",
            Error
        );

    public static readonly OutcomeCode<QualitySizeGuideReferenceOutcomeData> QualitySizeGuideReferenceMismatch =
        new(
            "qualitySizeGuideReferenceMismatch",
            "The guide's quality profile names a quality definition that does not exist.",
            Error
        );

    public static readonly OutcomeCode<QualitySizeGuideLabelsOutcomeData> QualitySizeAmbiguousGuideReference =
        new(
            "qualitySizeAmbiguousGuideReference",
            "The guide's quality profile names more than one quality definition.",
            Error
        );

    // Media naming
    public static readonly OutcomeCode<MediaNamingReferenceOutcomeData> MediaNamingReferenceMismatch =
        new(
            "mediaNamingReferenceMismatch",
            "A media naming setting names a format key that the guide does not have.",
            Error
        );

    public static IEnumerable<IOutcomeCode> All =>
        typeof(OutcomeCodes)
            .GetFields(BindingFlags.Public | BindingFlags.Static)
            .Select(x => x.GetValue(null))
            .OfType<IOutcomeCode>();
}
