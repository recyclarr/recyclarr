namespace Recyclarr.Pipelines.Effective;

/// <summary>
/// A custom format the configuration brings in. <see cref="Name"/> is null when the guide does not
/// have it. Without <see cref="UsedBy"/> entries it syncs, but no profile scores it.
/// </summary>
public sealed record EffectiveCustomFormat
{
    public required string TrashId { get; init; }
    public string? Name { get; init; }
    public ConfigurationSkipReason? SkipReason { get; init; }
    public required IReadOnlyList<CustomFormatUse> UsedBy { get; init; }
}

/// <summary>
/// A profile that a custom format is in, with every way it gets there. <see cref="Score"/> is null
/// when neither configuration nor guide has one, and syncs then leave the profile's score alone.
/// </summary>
public sealed record CustomFormatUse(
    string Profile,
    int? Score,
    int? GuideScore,
    IReadOnlyList<CustomFormatUseSource> Sources
);

/// <summary>One way a custom format gets into a profile.</summary>
public closed record CustomFormatUseSource;

/// <summary>The configuration names the custom format itself.</summary>
public sealed record IndividualSource : CustomFormatUseSource;

/// <summary>A custom format group that the profile uses contains it.</summary>
public sealed record GroupSource(string TrashId, string Name) : CustomFormatUseSource;

/// <summary>The guide profile that the profile is based on contains it.</summary>
public sealed record GuideProfileSource : CustomFormatUseSource;

/// <summary>A custom format group that one profile uses, with all of the guide's members.</summary>
public sealed record EffectiveCustomFormatGroup(
    string TrashId,
    string Name,
    IReadOnlyList<EffectiveGroupMember> Members
);

/// <summary>
/// A member of a group. The guide always includes <see cref="Required"/> members, and
/// <see cref="OnByDefault"/> ones until the configuration excludes them. <see cref="Included"/>
/// says whether the profile gets it.
/// </summary>
public sealed record EffectiveGroupMember(
    string TrashId,
    string Name,
    bool Required,
    bool OnByDefault,
    bool Included
);
