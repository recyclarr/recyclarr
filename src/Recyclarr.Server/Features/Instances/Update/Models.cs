using System.Text.Json.Serialization;
using FastEndpoints;
using FluentValidation;

namespace Recyclarr.Server.Features.Instances.Update;

/// <summary>
/// Changes to an API instance. An absent field keeps its stored value. The service cannot change.
/// </summary>
/// <remarks>
/// The route and the body both carry a <c>name</c>: the route names the instance to change, the
/// body its new name. The endpoint reads the route value itself; this record holds only the body.
/// </remarks>
internal sealed record UpdateInstanceRequest
{
    /// <summary>A new name. Renaming keeps the instance's sync history.</summary>
    [JsonPropertyName("name")]
    public string? NewName { get; init; }

    public string? BaseUrl { get; init; }

    /// <summary>A new API key. Absent keeps the stored key, which no response ever contains.</summary>
    public string? ApiKey { get; init; }

    /// <summary>
    /// Whether syncs that name no instances include the instance. Absent keeps the stored value.
    /// </summary>
    public bool? Enabled { get; init; }
}

internal sealed class Validator : Validator<UpdateInstanceRequest>
{
    public Validator()
    {
        RuleFor(x => x.NewName!)
            .InstanceName()
            .OverridePropertyName("name")
            .When(x => x.NewName is not null);
        RuleFor(x => x.BaseUrl!).InstanceBaseUrl().When(x => x.BaseUrl is not null);
        RuleFor(x => x.ApiKey!).InstanceApiKey().When(x => x.ApiKey is not null);
    }
}
