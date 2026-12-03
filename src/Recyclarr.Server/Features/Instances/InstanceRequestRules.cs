using FluentValidation;
using Recyclarr.Server.Api;

namespace Recyclarr.Server.Features.Instances;

/// <summary>
/// Request format rules shared by the instance write endpoints. Checks that need the rest of the
/// configuration (duplicate names, shared base URLs) run when the write is applied.
/// </summary>
internal static class InstanceRequestRules
{
    private static readonly char[] UrlBreakingCharacters = ['/', '\\', '?', '#'];

    public static bool IsHttpUrl(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri)
        && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);

    extension<T>(IRuleBuilder<T, string> rule)
    {
        public IRuleBuilderOptions<T, string> InstanceName() =>
            rule.Required()
                .LengthAtMost(128)
                .Must(x => x.IndexOfAny(UrlBreakingCharacters) < 0 && !x.Any(char.IsControl))
                .WithProblem(
                    ProblemCodes.InvalidInstanceName,
                    "The name cannot contain /, \\, ?, #, or control characters."
                );

        public IRuleBuilderOptions<T, string> InstanceBaseUrl() =>
            rule.LengthAtMost(2048)
                .Must(IsHttpUrl)
                .WithProblem(ProblemCodes.InvalidUrl, "The base URL must be an http or https URL.");

        public IRuleBuilderOptions<T, string> InstanceApiKey() => rule.Required().LengthAtMost(256);
    }
}
