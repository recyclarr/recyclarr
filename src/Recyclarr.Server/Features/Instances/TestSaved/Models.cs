using FastEndpoints;
using FluentValidation;

namespace Recyclarr.Server.Features.Instances.TestSaved;

internal sealed record TestSavedInstanceRequest
{
    /// <summary>The instance name; matching ignores case.</summary>
    public string Name { get; init; } = "";

    /// <summary>
    /// A base URL to test instead of the saved one, starting with `http://` or `https://`.
    /// </summary>
    public string? BaseUrl { get; init; }

    /// <summary>An API key to test instead of the saved one.</summary>
    public string? ApiKey { get; init; }
}

internal sealed class Validator : Validator<TestSavedInstanceRequest>
{
    public Validator()
    {
        RuleFor(x => x.BaseUrl!).InstanceBaseUrl().When(x => x.BaseUrl is not null);
        RuleFor(x => x.ApiKey).NotEmpty().MaximumLength(256).When(x => x.ApiKey is not null);
    }
}
