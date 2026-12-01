using FluentValidation.Results;
using Recyclarr.Config.Models;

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
/// One reason an instance definition failed a check. <see cref="Field"/> names the setting the
/// error is about, so a client can show it beside that setting; it is null when the error is about
/// no single setting (an unreadable file, a YAML section check).
/// </summary>
internal sealed record InstanceError(InstanceField? Field, string Message)
{
    public static InstanceError General(string message) => new(null, message);

    /// <summary>
    /// A failure from the shared instance validator, with its field when it has one. The property
    /// name is compared ignoring case, because the HTTP framework sets FluentValidation's global
    /// property name resolver to camelCase.
    /// </summary>
    public static InstanceError From(ValidationFailure failure) =>
        new(FieldOf(failure.PropertyName), failure.ErrorMessage);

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
