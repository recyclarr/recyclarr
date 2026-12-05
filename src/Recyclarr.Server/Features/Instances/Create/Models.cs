using FastEndpoints;
using Recyclarr.Server.Features.Guide;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Features.Instances.Create;

internal sealed record CreateInstanceRequest
{
    /// <summary>
    /// The instance name; unique across YAML and API instances, ignoring case. It cannot contain
    /// `/`, `\`, `?`, `#`, or control characters, because it is part of the instance's URL.
    /// </summary>
    public string Name { get; init; } = "";

    public SupportedServices Service { get; init; }

    /// <summary>The base URL, starting with `http://` or `https://`.</summary>
    public string BaseUrl { get; init; } = "";

    /// <summary>The API key Recyclarr sends to the instance. No response ever contains it.</summary>
    public string ApiKey { get; init; } = "";

    /// <summary>
    /// Whether syncs that name no instances include the instance (scheduled syncs, Sync all,
    /// `recyclarr sync` without instance names). A sync that names it runs it either way. Defaults
    /// to `true`.
    /// </summary>
    public bool Enabled { get; init; } = true;
}

internal sealed class Validator : Validator<CreateInstanceRequest>
{
    public Validator()
    {
        RuleFor(x => x.Name).InstanceName();
        RuleFor(x => x.Service).SupportedService();
        RuleFor(x => x.BaseUrl).InstanceBaseUrl();
        RuleFor(x => x.ApiKey).InstanceApiKey();
    }
}
