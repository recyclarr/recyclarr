using FastEndpoints;
using FluentValidation;
using Recyclarr.Server.Api;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Features.Guide;

// Every guide collection is scoped to one service: /guide/{service}/...
internal sealed record GuideRequest
{
    public const string InvalidServiceResponse = "The service is not `radarr` or `sonarr`.";

    public static readonly AllowedValuesProblemData AllowedServices = new(["radarr", "sonarr"]);

    /// <summary>The service whose guide data to return: `radarr` or `sonarr`.</summary>
    public SupportedServices Service { get; init; }
}

internal sealed class GuideRequestValidator : Validator<GuideRequest>
{
    public GuideRequestValidator()
    {
        RuleFor(x => x.Service).SupportedService();
    }
}

internal static class ServiceRuleExtensions
{
    extension<T, TProperty>(IRuleBuilder<T, TProperty> rule)
    {
        /// <summary>Accepts only a <see cref="SupportedServices"/> value.</summary>
        public IRuleBuilderOptions<T, TProperty> SupportedService() =>
            rule.IsInEnum()
                .WithProblem(
                    ProblemCodes.ValueNotAllowed,
                    GuideRequest.InvalidServiceResponse,
                    GuideRequest.AllowedServices
                );
    }
}
