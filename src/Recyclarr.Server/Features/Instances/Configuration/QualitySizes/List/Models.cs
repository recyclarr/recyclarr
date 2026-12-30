using Recyclarr.Pipelines.Effective;

namespace Recyclarr.Server.Features.Instances.Configuration.QualitySizes.List;

internal sealed record ListInstanceQualitySizesRequest
{
    /// <summary>The instance name; matching ignores case.</summary>
    public string Name { get; init; } = "";
}

internal sealed record ListInstanceQualitySizesResponse(
    IReadOnlyList<InstanceQualitySizesResponse> Items
);

/// <summary>One set of quality sizes that the instance or one of its profiles uses.</summary>
internal sealed record InstanceQualitySizesResponse
{
    /// <summary>
    /// Identifies the set; the instance configuration refers to it. It stays the same while the
    /// set's settings do, and carries no other meaning.
    /// </summary>
    public required string Id { get; init; }

    /// <summary>
    /// The type of the guide sizes it is based on, such as `movie`. Not unique: a set whose values
    /// the configuration changes keeps the guide's name.
    /// </summary>
    public required string Name { get; init; }

    /// <summary>
    /// Where the preferred size of every quality lies between its minimum and maximum, from 0 to 1.
    /// Absent when each quality keeps its own preferred size.
    /// </summary>
    public decimal? PreferredRatio { get; init; }

    /// <summary>
    /// Why syncs use none of these sizes, with the outcome code that sync results give; absent when
    /// they use them. More codes may be added.
    /// </summary>
    public string? SkipReason { get; init; }

    /// <summary>Empty when the guide has no sizes of this type.</summary>
    public required IReadOnlyList<InstanceQualitySizeResponse> Qualities { get; init; }

    public static InstanceQualitySizesResponse From(EffectiveQualitySizes sizes) =>
        new()
        {
            Id = sizes.Id,
            Name = sizes.Name,
            PreferredRatio = sizes.PreferredRatio,
            SkipReason = sizes.SkipReason?.ToOutcomeCode(),
            Qualities = [.. sizes.Qualities.Select(InstanceQualitySizeResponse.From)],
        };
}

/// <summary>The sizes of one quality, in megabytes per minute.</summary>
internal sealed record InstanceQualitySizeResponse
{
    /// <summary>The quality, such as `Bluray-1080p`.</summary>
    public required string Name { get; init; }

    public required SizeValueResponse Min { get; init; }
    public required SizeValueResponse Preferred { get; init; }
    public required SizeValueResponse Max { get; init; }

    /// <summary>
    /// Why syncs leave this quality's sizes alone, with the outcome code that sync results give;
    /// absent when they set them. More codes may be added.
    /// </summary>
    public string? SkipReason { get; init; }

    public static InstanceQualitySizeResponse From(EffectiveQualitySize size) =>
        new()
        {
            Name = size.Quality,
            Min = SizeValueResponse.From(size.Min),
            Preferred = SizeValueResponse.From(size.Preferred),
            Max = SizeValueResponse.From(size.Max),
            SkipReason = size.SkipReason?.ToOutcomeCode(),
        };
}

/// <summary>A size that syncs set, beside the guide's.</summary>
internal sealed record SizeValueResponse
{
    /// <summary>Absent when unlimited.</summary>
    public decimal? Value { get; init; }

    /// <summary>The guide's size; absent when unlimited.</summary>
    public decimal? GuideValue { get; init; }

    public static SizeValueResponse From(EffectiveSetting<decimal?> size) =>
        new() { Value = size.Value, GuideValue = size.GuideValue };
}
