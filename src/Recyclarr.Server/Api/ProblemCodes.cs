using System.Reflection;
using FluentValidation;
using FluentValidation.Results;
using Recyclarr.Server.Sync.Results;

namespace Recyclarr.Server.Api;

/// <summary>
/// A problem code as published in the API: its wire value and the type of its data. Codes follow
/// the same contract rules as outcome codes (ADR-016).
/// </summary>
internal sealed record ProblemCode(string Value, string Description) : IOutcomeCode
{
    public Type? DataType => null;

    /// <summary>A failure that request validation and endpoints report through FastEndpoints.</summary>
    public ValidationFailure Failure(string detail, string? field = null) =>
        new(field ?? ErrorResponses.GeneralErrorsField, detail) { ErrorCode = Value };

    public ProblemResponse Create(string detail, string? field = null) =>
        new()
        {
            Field = field,
            Code = Value,
            Detail = detail,
            Links = [],
        };
}

/// <summary>A code whose problems always carry data of type <typeparamref name="TData"/>.</summary>
internal sealed record ProblemCode<TData>(string Value, string Description) : IOutcomeCode
    where TData : class
{
    public Type? DataType => typeof(TData);

    /// <inheritdoc cref="ProblemCode.Failure"/>
    public ValidationFailure Failure(string detail, TData data, string? field = null) =>
        new(field ?? ErrorResponses.GeneralErrorsField, detail)
        {
            ErrorCode = Value,
            CustomState = data,
        };

    public ProblemResponse Create(string detail, TData data, string? field = null) =>
        new()
        {
            Field = field,
            Code = Value,
            Detail = detail,
            Links = [],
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
    public static readonly ProblemCode InvalidRequest = new(
        "invalidRequest",
        "The request is not valid in a way that no other code describes."
    );

    public static readonly ProblemCode MalformedBody = new(
        "malformedBody",
        "The request body is not valid JSON."
    );

    public static readonly ProblemCode InvalidValue = new(
        "invalidValue",
        "A request value is not valid in a way that no other code describes."
    );

    public static readonly ProblemCode<AllowedValuesProblemData> ValueNotAllowed = new(
        "valueNotAllowed",
        "A request value is not one of the values the input accepts."
    );

    public static readonly ProblemCode ValueRequired = new(
        "valueRequired",
        "A required request value is missing or empty."
    );

    public static readonly ProblemCode<MaximumLengthProblemData> ValueTooLong = new(
        "valueTooLong",
        "A request value is longer than the input allows."
    );

    public static readonly ProblemCode InvalidUrl = new(
        "invalidUrl",
        "A base URL is not an absolute http or https URL."
    );

    public static readonly ProblemCode ApiKeyRequired = new(
        "apiKeyRequired",
        "The request has no valid server API key."
    );

    public static readonly ProblemCode CrossSiteRequest = new(
        "crossSiteRequest",
        "A browser sent a request that changes data from a page other than the Recyclarr web UI."
    );

    public static readonly ProblemCode NoBrowserSession = new(
        "noBrowserSession",
        "The request used the server API key, or the server needs no sign-in, so it has no "
            + "browser session to read or end."
    );

    public static readonly ProblemCode SignInNotConfigured = new(
        "signInNotConfigured",
        "The sign-in method the request uses is not configured on the server."
    );

    public static readonly ProblemCode TooManySignIns = new(
        "tooManySignIns",
        "Too many sign-ins failed, or too many single sign-ons are in progress; the `Retry-After` "
            + "header says when to try again."
    );

    public static readonly ProblemCode IdentityProviderUnavailable = new(
        "identityProviderUnavailable",
        "The server cannot reach the identity provider, or the provider's discovery document is "
            + "not valid."
    );

    public static readonly ProblemCode WrongCredentials = new(
        "wrongCredentials",
        "The username or password is wrong."
    );

    public static readonly ProblemCode ProviderDataLoading = new(
        "providerDataLoading",
        "The server is still loading the provider data that the request needs; the `Retry-After` "
            + "header says when to try again."
    );

    public static readonly ProblemCode<ProvidersProblemData> ProviderDataUnavailable = new(
        "providerDataUnavailable",
        "The server has no saved data of at least one resource provider and could not download "
            + "it. It keeps trying."
    );

    public static readonly ProblemCode ConfigTemplateNotFound = new(
        "configTemplateNotFound",
        "No config template has the requested ID."
    );

    public static readonly ProblemCode InstanceNotFound = new(
        "instanceNotFound",
        "No instance has the requested name."
    );

    public static readonly ProblemCode CustomFormatNotFound = new(
        "customFormatNotFound",
        "The instance has no custom format with the requested ID."
    );

    public static readonly ProblemCode InvalidInstanceName = new(
        "invalidInstanceName",
        "An instance name contains /, \\, ?, #, or control characters."
    );

    public static readonly ProblemCode<InstanceProblemData> InstanceNameTaken = new(
        "instanceNameTaken",
        "Another instance already has this name."
    );

    public static readonly ProblemCode<InstanceProblemData> InstanceFromYaml = new(
        "instanceFromYaml",
        "The instance comes from a YAML file, so the API cannot change or delete it."
    );

    // Instance check errors. They appear in error responses and in each instance's error list.
    public static readonly ProblemCode InvalidInstanceConfig = new(
        "invalidInstanceConfig",
        "An instance's configuration is not valid in a way that no other code describes."
    );

    public static readonly ProblemCode ConfigFileUnreadable = new(
        "configFileUnreadable",
        "The YAML file that defines the instance could not be read."
    );

    public static readonly ProblemCode DuplicateInstanceName = new(
        "duplicateInstanceName",
        "More than one place defines an instance with this name, and none of them is the "
            + "definition in use."
    );

    public static readonly ProblemCode InstanceRemoved = new(
        "instanceRemoved",
        "A valid instance is no longer defined anywhere."
    );

    public static readonly ProblemCode<InstancesProblemData> BaseUrlShared = new(
        "baseUrlShared",
        "The instance has the same base URL as other instances."
    );

    public static readonly ProblemCode<BrokenInstanceProblemData> InstanceWouldBreak = new(
        "instanceWouldBreak",
        "The change would make another valid instance fail its checks, so it was not applied."
    );

    public static readonly ProblemCode<ServiceFailureProblemData> ServiceRequestFailed = new(
        "serviceRequestFailed",
        "A call to the Sonarr or Radarr instance failed."
    );

    public static readonly ProblemCode NoInstancesConfigured = new(
        "noInstancesConfigured",
        "The server configuration has no instances."
    );

    public static readonly ProblemCode NoInstancesSelected = new(
        "noInstancesSelected",
        "The request's service and instance filters match no configured instance, or no enabled "
            + "instance when the request names none."
    );

    public static readonly ProblemCode<InstanceProblemData> UnknownInstance = new(
        "unknownInstance",
        "The request names an instance that the configuration does not have."
    );

    public static readonly ProblemCode<InstanceProblemData> InstanceLeftOut = new(
        "instanceLeftOut",
        "The request names an instance that is left out of syncs until its errors are fixed."
    );

    public static readonly ProblemCode SyncJobNotFound = new(
        "syncJobNotFound",
        "No sync job has the requested ID."
    );

    public static readonly ProblemCode SyncJobNotFinished = new(
        "syncJobNotFinished",
        "The sync job has not finished, so it has no results yet."
    );

    public static readonly ProblemCode SyncJobSkipped = new(
        "syncJobSkipped",
        "The sync job was skipped, so it has no results."
    );

    public static readonly ProblemCode SyncResultsUnavailable = new(
        "syncResultsUnavailable",
        "The server could not read the sync job's results."
    );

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
        /// <summary>Reports the rule's failure with a published problem code.</summary>
        public IRuleBuilderOptions<T, TProperty> WithProblem(ProblemCode code, string detail) =>
            rule.WithErrorCode(code.Value).WithMessage(detail);

        /// <summary>Reports the rule's failure with a published problem code and its data.</summary>
        public IRuleBuilderOptions<T, TProperty> WithProblem<TData>(
            ProblemCode<TData> code,
            string detail,
            TData data
        )
            where TData : class =>
            rule.WithErrorCode(code.Value).WithMessage(detail).WithState(_ => data);
    }

    extension<T>(IRuleBuilder<T, string> rule)
    {
        public IRuleBuilderOptions<T, string> Required() =>
            rule.NotEmpty().WithProblem(ProblemCodes.ValueRequired, "A value is required.");

        public IRuleBuilderOptions<T, string> LengthAtMost(int maximum) =>
            rule.MaximumLength(maximum)
                .WithProblem(
                    ProblemCodes.ValueTooLong,
                    $"The value must be at most {maximum} characters.",
                    new MaximumLengthProblemData(maximum)
                );
    }
}

// The data shapes of problem codes. The OpenAPI document publishes them as schemas because no
// endpoint references them directly.

/// <summary>The values the input accepts.</summary>
internal sealed record AllowedValuesProblemData(IReadOnlyList<string> Allowed);

/// <summary>The longest value the input accepts, in characters.</summary>
internal sealed record MaximumLengthProblemData(int Maximum);

/// <summary>The instance the problem is about.</summary>
internal sealed record InstanceProblemData(string Instance);

/// <summary>The names of the resource providers without data.</summary>
internal sealed record ProvidersProblemData(IReadOnlyList<string> Providers);

/// <summary>The other instances involved.</summary>
internal sealed record InstancesProblemData(IReadOnlyList<string> Instances);

/// <summary>Another instance that the change would make fail its checks, and why.</summary>
internal sealed record BrokenInstanceProblemData(
    string Instance,
    IReadOnlyList<ProblemResponse> Problems
);

/// <summary>Why the call to the Sonarr or Radarr instance failed.</summary>
internal sealed record ServiceFailureProblemData(InstanceFailureCategory Failure);
