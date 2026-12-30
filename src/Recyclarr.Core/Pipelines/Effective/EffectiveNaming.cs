using Recyclarr.Pipelines.MediaNaming;

namespace Recyclarr.Pipelines.Effective;

/// <summary>
/// One naming setting a service has. <see cref="Setting"/> is the name sync results use for it.
/// </summary>
public closed record EffectiveNamingSetting
{
    public required string Setting { get; init; }
}

/// <summary><see cref="Value"/> is null when nothing sets it.</summary>
public sealed record EffectiveNamingToggle : EffectiveNamingSetting
{
    public bool? Value { get; init; }
}

/// <summary>
/// A format chosen by its name in the guide. <see cref="Name"/> is null when nothing sets it, and
/// <see cref="Pattern"/> is null when the guide has no format with that name.
/// </summary>
public sealed record EffectiveNamingFormat : EffectiveNamingSetting
{
    public string? Name { get; init; }
    public string? Pattern { get; init; }
    public ConfigurationSkipReason? SkipReason { get; init; }

    internal static EffectiveNamingFormat From(string setting, NamingFormat format) =>
        new()
        {
            Setting = setting,
            Name = format.Key,
            Pattern = format.Pattern,
            SkipReason = format.IsMissingFromGuide
                ? ConfigurationSkipReason.NamingFormatNotInGuide
                : null,
        };
}
