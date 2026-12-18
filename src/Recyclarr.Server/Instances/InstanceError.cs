using FluentValidation.Results;
using Recyclarr.Common;
using Recyclarr.Config.Models;
using Recyclarr.Server.Api;
using Recyclarr.Server.Diagnostics;
using Recyclarr.Server.Sync.Results;

namespace Recyclarr.Server.Instances;

/// <summary>
/// The instance setting an error is about. The set grows as the API learns to set more sections,
/// so clients receive it as a string.
/// </summary>
internal enum InstanceField
{
    Name,
    BaseUrl,
    ApiKey,
}

/// <summary>
/// One reason an instance definition failed a check, as a published problem code with its data and
/// an English <see cref="Message"/> (ADR-043). <see cref="Field"/> names the setting the error is
/// about, so a client can show it beside that setting; it is null when the error is about no
/// single setting (an unreadable file, a YAML section check). <see cref="Links"/> are
/// documentation pages about the error.
/// </summary>
internal sealed record InstanceError(
    InstanceField? Field,
    IOutcomeCode Code,
    string Message,
    object? Data,
    IReadOnlyList<DocumentationLink> Links
)
{
    public static InstanceError Of(ProblemCode code, string message, InstanceField? field = null) =>
        new(field, code, message, null, []);

    public static InstanceError Of<TData>(
        ProblemCode<TData> code,
        string message,
        TData data,
        InstanceField? field = null
    )
        where TData : class => new(field, code, message, data, []);

    /// <summary>
    /// A failure from the shared instance validator, with its field when it has one. The property
    /// name is compared ignoring case, because the HTTP framework sets FluentValidation's global
    /// property name resolver to camelCase. The validator's error codes are published problem
    /// codes; a failure without one reports the general configuration code.
    /// </summary>
    public static InstanceError From(ValidationFailure failure) =>
        new(
            FieldOf(failure.PropertyName),
            ProblemCodes.Find(failure.ErrorCode) ?? ProblemCodes.InvalidInstanceConfig,
            failure.ErrorMessage,
            null,
            []
        );

    public ProblemResponse ToProblem() =>
        new()
        {
            Field = FieldName,
            Code = Code.Value,
            Detail = Message,
            Links = Links.ToResponses(),
            Data = Data,
        };

    private static InstanceField? FieldOf(string propertyName)
    {
        if (propertyName.Equals(nameof(IServiceConfiguration.BaseUrl), Ignore))
        {
            return InstanceField.BaseUrl;
        }

        return propertyName.Equals(nameof(IServiceConfiguration.ApiKey), Ignore)
            ? InstanceField.ApiKey
            : null;
    }

    private const StringComparison Ignore = StringComparison.OrdinalIgnoreCase;

    /// <summary>The wire name of <see cref="Field"/> (`name`, `baseUrl`, `apiKey`), or null.</summary>
    public string? FieldName =>
        Field switch
        {
            InstanceField.Name => "name",
            InstanceField.BaseUrl => "baseUrl",
            InstanceField.ApiKey => "apiKey",
            null => null,
            _ => throw new InvalidOperationException($"Unknown field {Field}"),
        };
}
