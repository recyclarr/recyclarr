using System.ComponentModel;
using Recyclarr.Cli.Console.Helpers;
using Spectre.Console;
using Spectre.Console.Cli;

namespace Recyclarr.Cli.Console.Commands;

internal class ListCommandSettings : BaseCommandSettings
{
    [CommandOption("--format <FORMAT>")]
    [EnumDescription<ListOutputFormat>(
        "Print machine-readable output instead of tables (mutually exclusive with --log)."
    )]
    public string? FormatValue { get; init; }

    [CommandOption("--raw")]
    [Description("Deprecated: use --format tsv.")]
    public bool Raw { get; init; }

    /// <summary>
    /// <c>--raw</c> stays an alias of <c>--format tsv</c> until it is removed in v10.
    /// </summary>
    public bool IsTsv =>
        Raw || OutputFormatOption.Parse<ListOutputFormat>(FormatValue) == ListOutputFormat.Tsv;

    public override bool IsMachineOutput => IsTsv;

    public override IReadOnlyList<string> Deprecations =>
        Raw ? ["--raw is deprecated and will be removed in v10; use --format tsv instead."] : [];

    public override ValidationResult Validate()
    {
        var format = OutputFormatOption.Validate<ListOutputFormat>(FormatValue);
        if (!format.Successful)
        {
            return format;
        }

        if (Raw && FormatValue is not null)
        {
            return ValidationResult.Error(
                "Cannot use --raw with --format. --raw is deprecated; use --format tsv."
            );
        }

        if (Raw && IsLogMode)
        {
            return ValidationResult.Error(
                "Cannot use --raw with --log. "
                    + "Use --raw for machine-readable output or --log for diagnostics."
            );
        }

        return base.Validate();
    }
}
