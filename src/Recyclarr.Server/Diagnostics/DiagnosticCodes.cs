using System.Reflection;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Diagnostics.List;
using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Sync.Results;
using static Recyclarr.Server.Features.Sync.GetResults.OutcomeSeverity;

namespace Recyclarr.Server.Diagnostics;

/// <summary>
/// A diagnostic code as published in the API: its wire value, what it means, the severity every
/// diagnostic with this code carries, and the type of its data. Codes follow the same contract
/// rules as outcome codes (ADR-016).
/// </summary>
internal sealed record DiagnosticCode<TData>(
    string Value,
    string Description,
    OutcomeSeverity Severity
) : IOutcomeCode
    where TData : class
{
    public Type? DataType => typeof(TData);

    /// <summary>
    /// Creates a diagnostic whose ID combines this code with <paramref name="key"/>. The key names
    /// the thing the problem is about, such as a variable or provider; the same problem must
    /// always produce the same key, because the ID must stay stable while the problem lasts.
    /// </summary>
    public DiagnosticResponse Create(
        string key,
        string message,
        TData data,
        IReadOnlyList<DocumentationLinkResponse>? links = null
    ) =>
        new()
        {
            Id = $"{Value}:{key}",
            Code = Value,
            Severity = Severity,
            Message = message,
            Links = links ?? [],
            Data = data,
        };
}

/// <summary>
/// Every diagnostic code the API publishes. The OpenAPI document reads the public static fields of
/// this class to map codes to data schemas, so each code must be declared here. Wire values are
/// literals for the reason given on <see cref="OutcomeCodes"/>.
/// </summary>
internal static class DiagnosticCodes
{
    public static readonly DiagnosticCode<EnvironmentVariableDiagnosticData> EnvironmentVariableRemoved =
        new(
            "environmentVariableRemoved",
            "A Recyclarr 8 environment variable is still set; it has no effect.",
            Warning
        );

    public static readonly DiagnosticCode<EnvironmentVariableDiagnosticData> EnvironmentVariableDeprecated =
        new(
            "environmentVariableDeprecated",
            "An environment variable has a value that still works but is deprecated.",
            Warning
        );

    public static readonly DiagnosticCode<SettingDiagnosticData> SettingDeprecated = new(
        "settingDeprecated",
        "A settings file uses a deprecated setting.",
        Warning
    );

    public static readonly DiagnosticCode<ConfigFileDiagnosticData> ConfigPropertyDeprecated = new(
        "configPropertyDeprecated",
        "A configuration file uses a deprecated property.",
        Warning
    );

    // The rest of this group are errors: the configuration the user asked for is not the one that
    // syncs (ADR-019).
    public static readonly DiagnosticCode<InstanceDiagnosticData> InstanceLeftOut = new(
        "instanceLeftOut",
        "An instance has never been valid, so it is left out of syncs until its errors are fixed.",
        Error
    );

    public static readonly DiagnosticCode<InstanceDiagnosticData> InstanceChangeRejected = new(
        "instanceChangeRejected",
        "A change to an instance, or one of its definitions, was rejected, so syncs keep using "
            + "its previous settings.",
        Error
    );

    public static readonly DiagnosticCode<ConfigFileErrorDiagnosticData> ConfigFileUnreadable = new(
        "configFileUnreadable",
        "A configuration file could not be read, so its instances keep their last working "
            + "settings.",
        Error
    );

    public static readonly DiagnosticCode<ProviderErrorsDiagnosticData> GuideUpdateRejected = new(
        "guideUpdateRejected",
        "A guide update would break the configuration, so syncs keep using the guide data from "
            + "before the update.",
        Warning
    );

    public static readonly DiagnosticCode<ProviderUpdateDiagnosticData> ResourceProviderUpdateFailed =
        new(
            "resourceProviderUpdateFailed",
            "A resource provider could not be updated, so syncs use its last downloaded data. "
                + "Without any, nothing syncs until a later attempt succeeds.",
            Warning
        );

    public static readonly DiagnosticCode<ProviderUpdateDiagnosticData> ResourceProviderUpdateDelayed =
        new(
            "resourceProviderUpdateDelayed",
            "The update of a resource provider was still downloading when the server stopped "
                + "waiting for it, so syncs use its last downloaded data until the update ends.",
            Warning
        );

    public static IEnumerable<IOutcomeCode> All =>
        typeof(DiagnosticCodes)
            .GetFields(BindingFlags.Public | BindingFlags.Static)
            .Select(x => x.GetValue(null))
            .OfType<IOutcomeCode>();
}

// The data shapes of diagnostic codes. The OpenAPI document publishes them as schemas because no
// endpoint references them directly.

/// <summary>A Recyclarr 8 environment variable that is still set.</summary>
internal sealed record EnvironmentVariableDiagnosticData(string Variable);

/// <summary>
/// A setting in a settings file. `line` is absent when the setting has no single location.
/// </summary>
internal sealed record SettingDiagnosticData(string File, int? Line);

/// <summary>The configuration file the problem is in. Absent when it is not known.</summary>
internal sealed record ConfigFileDiagnosticData(string? File);

/// <summary>
/// The instance a problem is about and why its latest definition was not used. `source` is `yaml`
/// or `api`; `file` is the YAML file, relative to the config directory, and is absent for API
/// instances. `errors` uses the problem codes of error responses.
/// </summary>
internal sealed record InstanceDiagnosticData(
    string Instance,
    string Source,
    string? File,
    IReadOnlyList<ProblemResponse> Errors
);

/// <summary>
/// A configuration file that could not be read, relative to the config directory. `file` is absent
/// when the problem covers every configuration file.
/// </summary>
internal sealed record ConfigFileErrorDiagnosticData(string? File, string Error);

/// <summary>
/// The resource provider whose update was held back, and the configuration errors the update
/// caused.
/// </summary>
internal sealed record ProviderErrorsDiagnosticData(string Provider, IReadOnlyList<string> Errors);

/// <summary>
/// The resource provider whose update failed or is delayed, and when its data last updated. `lastSuccessAt`
/// is absent when it never updated with its current source.
/// </summary>
internal sealed record ProviderUpdateDiagnosticData(string Provider, DateTimeOffset? LastSuccessAt);
