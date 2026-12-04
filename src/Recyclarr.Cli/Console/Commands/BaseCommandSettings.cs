using System.ComponentModel;
using Recyclarr.Cli.Console.Helpers;
using Spectre.Console.Cli;

namespace Recyclarr.Cli.Console.Commands;

internal class BaseCommandSettings : CommandSettings
{
    [CommandOption("--log [LEVEL]")]
    [EnumDescription<CliLogLevel>("Enable log output mode.")]
    [DefaultValue(CliLogLevel.Info)]
    public FlagValue<CliLogLevel> LogLevel { get; init; } = null!;

    /// <summary>
    /// Only <c>--log</c> selects log mode. Redirected output (pipes, files, <c>docker exec</c>
    /// without <c>-t</c>) keeps console output: Spectre.Console detects it as non-interactive and
    /// drops colors and live displays on its own.
    /// </summary>
    public bool IsLogMode => LogLevel.IsSet;

    /// <summary>
    /// The level <c>--log</c> selected, or Info without it; outside log mode the logger is
    /// silenced, so the level has no visible effect there.
    /// </summary>
    public CliLogLevel EffectiveLogLevel => LogLevel.IsSet ? LogLevel.Value : CliLogLevel.Info;
}
