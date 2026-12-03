using System.Reflection;
using FluentValidation;
using FluentValidation.Results;
using Recyclarr.Server.Sync.Results;

namespace Recyclarr.Server.Api;

/// <summary>
/// A problem code as published in the API: its wire value and the type of its data. Codes follow
/// the same contract rules as outcome codes (ADR-016).
/// </summary>
internal sealed class ProblemCode(string value) : IOutcomeCode
{
    public string Value => value;
    public Type? DataType => null;

    /// <summary>A failure that request validation and endpoints report through FastEndpoints.</summary>
    public ValidationFailure Failure(string detail, string? field = null) =>
        new(field ?? ErrorResponses.GeneralErrorsField, detail) { ErrorCode = value };

    public ProblemResponse Create(string detail, string? field = null) =>
        new()
        {
            Field = field,
            Code = value,
            Detail = detail,
        };
}

/// <summary>A code whose problems always carry data of type <typeparamref name="TData"/>.</summary>
internal sealed class ProblemCode<TData>(string value) : IOutcomeCode
    where TData : class
{
    public string Value => value;
    public Type? DataType { get; } = typeof(TData);

    public ProblemResponse Create(string detail, TData data, string? field = null) =>
        new()
        {
            Field = field,
            Code = value,
            Detail = detail,
            Data = data,
        };
}

/// <summary>
/// Every problem code the API publishes. Error responses carry only these codes, never a code or
/// text from a library, so the OpenAPI document reads the public static fields of this class to
/// map codes to data schemas. Wire values are literals for the reason given on
/// <see cref="OutcomeCodes"/>.
/// </summary>
internal static class ProblemCodes
{
    // Request problems that no endpoint words itself: unreadable input, or a failure without a
    // Recyclarr code.
    public static readonly ProblemCode InvalidRequest = new("invalidRequest");
    public static readonly ProblemCode MalformedBody = new("malformedBody");
    public static readonly ProblemCode InvalidValue = new("invalidValue");

    public static readonly ProblemCode<AllowedValuesProblemData> ValueNotAllowed = new(
        "valueNotAllowed"
    );

    public static readonly ProblemCode ApiKeyRequired = new("apiKeyRequired");

    public static readonly ProblemCode ConfigTemplateNotFound = new("configTemplateNotFound");
    public static readonly ProblemCode InstanceNotFound = new("instanceNotFound");
    public static readonly ProblemCode CustomFormatNotFound = new("customFormatNotFound");

    public static readonly ProblemCode<ServiceFailureProblemData> ServiceRequestFailed = new(
        "serviceRequestFailed"
    );

    public static readonly ProblemCode NoInstancesConfigured = new("noInstancesConfigured");
    public static readonly ProblemCode NoInstancesSelected = new("noInstancesSelected");
    public static readonly ProblemCode<InstanceProblemData> UnknownInstance = new(
        "unknownInstance"
    );

    public static readonly ProblemCode SyncJobNotFound = new("syncJobNotFound");
    public static readonly ProblemCode SyncJobNotFinished = new("syncJobNotFinished");
    public static readonly ProblemCode SyncJobSkipped = new("syncJobSkipped");
    public static readonly ProblemCode SyncResultsUnavailable = new("syncResultsUnavailable");

    public static IEnumerable<IOutcomeCode> All =>
        typeof(ProblemCodes)
            .GetFields(BindingFlags.Public | BindingFlags.Static)
            .Select(x => x.GetValue(null))
            .OfType<IOutcomeCode>();

    public static IOutcomeCode? Find(string? value) => All.FirstOrDefault(x => x.Value == value);
}

internal static class ProblemRuleExtensions
{
    extension<T, TProperty>(IRuleBuilderOptions<T, TProperty> rule)
    {
        /// <summary>Reports the rule's failure with a published problem code and its data.</summary>
        public IRuleBuilderOptions<T, TProperty> WithProblem<TData>(
            ProblemCode<TData> code,
            string detail,
            TData data
        )
            where TData : class =>
            rule.WithErrorCode(code.Value).WithMessage(detail).WithState(_ => data);
    }
}

// The data shapes of problem codes. The OpenAPI document publishes them as schemas because no
// endpoint references them directly.

/// <summary>The values the input accepts.</summary>
internal sealed record AllowedValuesProblemData(IReadOnlyList<string> Allowed);

/// <summary>The instance name the request gave.</summary>
internal sealed record InstanceProblemData(string Instance);

/// <summary>Why the call to the Sonarr or Radarr instance failed.</summary>
internal sealed record ServiceFailureProblemData(InstanceFailureCategory Failure);
