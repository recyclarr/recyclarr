using System.IO.Abstractions;
using Microsoft.Extensions.Options;
using Recyclarr.Logging;
using Recyclarr.Platform;
using Recyclarr.Server.Hosting;
using Recyclarr.Server.Observability;
using Recyclarr.Settings.Models;
using Serilog.Configuration;
using Serilog.Core;
using Serilog.Events;
using Serilog.Templates;
using Serilog.Templates.Themes;

namespace Recyclarr.Server.Logging;

/// <summary>
/// The server's logger, configured in two stages. Until <see cref="Reload"/> it writes only errors
/// to stderr; afterwards it uses the console format and log files from <c>server.logging</c>.
/// </summary>
/// <remarks>
/// The first stage reports failures that happen before settings are known to be valid (invalid
/// settings, a bad management port) on stderr, where a launching CLI or service manager sees them.
/// <see cref="Reload"/> runs once startup validation has passed. The app paths are resolved only
/// then: locating them can fail (a retired environment variable), and this logger is built with
/// the host, before the startup failure path can report that. This is an instance in DI rather
/// than Serilog's static bootstrap logger because tests start many hosts in one process.
/// </remarks>
internal sealed class ServerLogger(
    Lazy<IAppPaths> paths,
    LoggingLevelSwitch levelSwitch,
    ServerMode mode,
    IOptions<ServerSettings> settings,
    IOptions<LogJanitorSettings> janitorSettings,
    IConfiguration configuration
) : ILogger, IDisposable
{
    // Small enough to attach to a bug report.
    private const long MaxLogFileBytes = 10 * 1024 * 1024;

    private volatile Logger _inner = ErrorsToStderr(LogSetup.BaseConfiguration()).CreateLogger();

    public void Write(LogEvent logEvent)
    {
        _inner.Write(logEvent);
    }

    public void Reload()
    {
        var logging = settings.Value.Logging;
        var config = LogSetup.BaseConfiguration();

        if (logging.Files)
        {
            AddLogFiles(config);
        }

        var format = logging.Format
            ?? (Console.IsOutputRedirected ? ServerLogFormat.Json : ServerLogFormat.Text);

        if (mode == ServerMode.Ephemeral)
        {
            // An ephemeral server has no terminal, and its stdout carries only the READY handshake.
            // Errors go to stderr so the launching CLI can explain a failed startup (ADR-019);
            // everything else is in the log files.
            ErrorsToStderr(config);
        }
        else if (format == ServerLogFormat.Json)
        {
            config.WriteTo.Console(new JsonLogFormatter(), levelSwitch: levelSwitch);
        }
        else
        {
            config.WriteTo.Console(
                new ExpressionTemplate(LogSetup.ConsoleTemplate, theme: TemplateTheme.Code),
                levelSwitch: levelSwitch
            );
        }

        // The sink reads the standard OTEL_EXPORTER_OTLP_* variables itself; they override the
        // resource attributes given here. It follows the console level: below it are HTTP bodies
        // and debug detail, too much to send to a log service by default.
        if (ServerTelemetry.ExportsOtlp(configuration))
        {
            config.WriteTo.Logger(c =>
                c.MinimumLevel.ControlledBy(levelSwitch)
                    .WriteTo.OpenTelemetry(o =>
                        o.ResourceAttributes = new Dictionary<string, object>
                        {
                            ["service.name"] = ServerTelemetry.ServiceName(configuration),
                            ["service.version"] = ServerVersion.Informational,
                        }
                    )
            );
        }

        var previous = _inner;
        _inner = config.CreateLogger();
        previous.Dispose();
    }

    public void Dispose()
    {
        _inner.Dispose();
    }

    private void AddLogFiles(LoggerConfiguration config)
    {
        config
            .WriteTo.Conditional(
                e => e.Level >= LogEventLevel.Debug,
                sink => WriteToRollingFile(sink, "debug")
            )
            .WriteTo.Conditional(
                e => e.Level == LogEventLevel.Verbose,
                sink => WriteToRollingFile(sink, "verbose")
            );
    }

    /// <summary>
    /// Writes to one file per day (<c>recyclarr-debug-20261230.log</c>), which every server run of
    /// that day continues. A full file continues in a numbered one
    /// (<c>recyclarr-debug-20261230_001.log</c>).
    /// </summary>
    /// <remarks>
    /// The sink deletes the oldest files each time it opens one. It counts the debug and verbose
    /// logs separately, so each gets half of <c>log_janitor.max_files</c>.
    /// </remarks>
    private void WriteToRollingFile(LoggerSinkConfiguration sink, string kind)
    {
        sink.File(
            new ExpressionTemplate(LogSetup.FileTemplate),
            paths.Value.ServerLogDirectory.File($"recyclarr-{kind}-.log").FullName,
            fileSizeLimitBytes: MaxLogFileBytes,
            rollingInterval: RollingInterval.Day,
            rollOnFileSizeLimit: true,
            retainedFileCountLimit: Math.Max(1, janitorSettings.Value.MaxFiles / 2)
        );
    }

    /// <summary>
    /// A logger like this one's first stage, for failures that happen before any host exists.
    /// </summary>
    public static Logger CreateErrorsToStderr()
    {
        return ErrorsToStderr(LogSetup.BaseConfiguration()).CreateLogger();
    }

    private static LoggerConfiguration ErrorsToStderr(LoggerConfiguration config)
    {
        return config.WriteTo.Console(
            new ExpressionTemplate(LogSetup.BaseTemplate),
            restrictedToMinimumLevel: LogEventLevel.Error,
            standardErrorFromLevel: LogEventLevel.Error
        );
    }
}
