using Recyclarr.Cli.Console.Helpers;
using Spectre.Console;

namespace Recyclarr.Cli.Console.Commands;

/// <summary>
/// Parses and validates a command's <c>--format</c> value. The option is bound as text because
/// Spectre reports a value it cannot convert to a nullable enum as "Failed to convert 'x' to
/// Nullable`1"; validating here lets the error name the formats the command accepts.
/// </summary>
internal static class OutputFormatOption
{
    public static TFormat? Parse<TFormat>(string? value)
        where TFormat : struct, Enum
    {
        return value is not null && KebabCaseEnumTypeConverter<TFormat>.TryParse(value, out var f)
            ? f
            : null;
    }

    public static ValidationResult Validate<TFormat>(string? value)
        where TFormat : struct, Enum
    {
        if (value is null || Parse<TFormat>(value) is not null)
        {
            return ValidationResult.Success();
        }

        var valid = string.Join(", ", KebabCaseEnumTypeConverter<TFormat>.KebabCaseNames());
        return ValidationResult.Error(
            $"'{value}' is not a format this command supports. Valid values: {valid}"
        );
    }
}
