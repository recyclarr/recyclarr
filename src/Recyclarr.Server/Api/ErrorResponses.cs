using System.Text.Json;
using FastEndpoints;
using FluentValidation.Results;
using Microsoft.AspNetCore.WebUtilities;

namespace Recyclarr.Server.Api;

// Shapes every error response as ApiProblemDetails. Endpoints that need extension members derive
// from it and fill the common members through Apply. Only Recyclarr codes and Recyclarr text reach
// a client: a failure without a published code becomes a generic problem, and the library text is
// logged instead (ADR-043).
internal static class ErrorResponses
{
    // FastEndpoints files failures about no single input under this name; ServerApi sets it.
    public const string GeneralErrorsField = "GeneralErrors";

    private static readonly string LegacyGeneralErrorsKey = JsonNamingPolicy.CamelCase.ConvertName(
        GeneralErrorsField
    );

    extension(RouteHandlerBuilder builder)
    {
        // Declares the Problem Details shape that Build produces for each status code.
        public RouteHandlerBuilder ProducesProblems(params int[] statusCodes)
        {
            foreach (var status in statusCodes)
            {
                builder.Produces<ApiProblemDetails>(status, "application/problem+json");
            }

            return builder;
        }
    }

    public static ApiProblemDetails Build(
        List<ValidationFailure> failures,
        HttpContext context,
        int status
    )
    {
        var log = context.RequestServices.GetRequiredService<ILogger>();
        var problems = failures.Select(f => ToProblem(f, log)).ToList();
        var errors = problems
            .GroupBy(p => p.Field ?? LegacyGeneralErrorsKey)
            .ToDictionary(g => g.Key, IReadOnlyList<string> (g) => [.. g.Select(p => p.Detail)]);

        return Apply(
            new ApiProblemDetails
            {
                Problems = problems,
#pragma warning disable CS0618 // Clients built against Recyclarr 9.0 read errors; remove in v10
                Errors = errors,
#pragma warning restore CS0618
            },
            context,
            status
        );
    }

    public static T Apply<T>(T problem, HttpContext context, int status)
        where T : ApiProblemDetails =>
        // `with` copies the runtime type, so members of a derived problem survive.
        (T)(
            (ApiProblemDetails)problem with
            {
                Status = status,
                Title = problem.Title ?? ReasonPhrases.GetReasonPhrase(status),
                Instance = context.Request.Path,
                TraceId = context.TraceIdentifier,
            }
        );

    // Replaces FastEndpoints' default, which sends System.Text.Json's message with C# type names.
    public static ValidationFailure FromJsonException(JsonException exception)
    {
        var field =
            exception.Path is null or "$"
            || exception.Path.StartsWith("$[", StringComparison.Ordinal)
                ? (exception as JsonBindException)?.FieldName
                : exception.Path[2..];

        return field is null
            ? ProblemCodes.MalformedBody.Failure("The request body is not valid JSON.")
            : ProblemCodes.InvalidValue.Failure(InvalidValueDetail(field), field);
    }

    private static ProblemResponse ToProblem(ValidationFailure failure, ILogger log)
    {
        var field = failure.PropertyName is GeneralErrorsField or ""
            ? null
            : JsonNamingPolicy.CamelCase.ConvertName(failure.PropertyName);

        if (ProblemCodes.Find(failure.ErrorCode) is { } code)
        {
            return new ProblemResponse
            {
                Field = field,
                Code = code.Value,
                Detail = failure.ErrorMessage,
                Links = [],
                Data = failure.CustomState,
            };
        }

        // Model binding and library rules word these failures; their text never reaches clients.
        log.Debug(
            "Request failure without a problem code for {Field}: {Message}",
            field,
            failure.ErrorMessage
        );

        return field is null
            ? ProblemCodes.InvalidRequest.Create("The request is not valid.")
            : ProblemCodes.InvalidValue.Create(InvalidValueDetail(field), field);
    }

    private static string InvalidValueDetail(string field) => $"The {field} value is not valid.";
}
