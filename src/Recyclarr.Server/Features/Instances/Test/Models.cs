using FastEndpoints;
using Recyclarr.Server.Features.Guide;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Features.Instances.Test;

internal sealed record TestInstanceRequest
{
    public SupportedServices Service { get; init; }

    /// <summary>The base URL to connect to, starting with `http://` or `https://`.</summary>
    public string BaseUrl { get; init; } = "";

    public string ApiKey { get; init; } = "";
}

internal sealed class Validator : Validator<TestInstanceRequest>
{
    public Validator()
    {
        RuleFor(x => x.Service).SupportedService();
        RuleFor(x => x.BaseUrl).InstanceBaseUrl();
        RuleFor(x => x.ApiKey).InstanceApiKey();
    }
}
