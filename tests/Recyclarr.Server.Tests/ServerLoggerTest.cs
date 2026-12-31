using System.IO.Abstractions;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using Recyclarr.Platform;
using Recyclarr.Server.Hosting;
using Recyclarr.Server.Logging;
using Recyclarr.Settings.Models;
using Serilog.Core;
using Serilog.Events;

namespace Recyclarr.Server.Tests;

// The Serilog file sink writes through the real filesystem, so MockFileSystem cannot observe it.
internal sealed class ServerLoggerTest
{
    private IDirectoryInfo _root = null!;

    [Before(Test)]
    public void CreateRoot()
    {
        _root = new FileSystem().Directory.CreateTempSubdirectory("recyclarr-server-logger-");
    }

    [After(Test)]
    public void DeleteRoot()
    {
        _root.Delete(recursive: true);
    }

    [Test]
    public void Verbose_and_debug_events_are_written_to_separate_files()
    {
        var paths = CreatePaths();

        WriteLogs(paths, log =>
        {
            log.Verbose("verbose event");
            log.Debug("debug event");
        });

        var files = paths.ServerLogDirectory.GetFiles();
        files
            .Should()
            .ContainSingle(f => IsVerboseLog(f))
            .Which.ReadAllText()
            .Should()
            .Contain("verbose event")
            .And.NotContain("debug event");
        files
            .Should()
            .ContainSingle(f => IsDebugLog(f))
            .Which.ReadAllText()
            .Should()
            .Contain("debug event")
            .And.NotContain("verbose event");
    }

    [Test]
    public void Entry_after_an_exception_starts_on_its_own_line()
    {
        var paths = CreatePaths();

        WriteLogs(paths, log =>
        {
            log.Debug(CreateThrownException(), "failing event");
            log.Debug("next event");
        });

        paths
            .ServerLogDirectory.GetFiles("recyclarr-debug-*.log")
            .Should()
            .ContainSingle()
            .Which.ReadAllLines()
            .Should()
            .ContainMatch("[* DBG] next event");
    }

    [Test]
    [Arguments(ServerMode.Persistent)]
    [Arguments(ServerMode.Ephemeral)]
    public void Log_files_are_written_by_default(ServerMode mode)
    {
        var paths = CreatePaths();

        WriteLogs(paths, log => log.Information("event"), mode, new ServerLoggingSettings());

        paths.ServerLogDirectory.GetFiles().Should().NotBeEmpty();
    }

    [Test]
    public void Log_files_can_be_turned_off()
    {
        var paths = CreatePaths();

        WriteLogs(
            paths,
            log => log.Information("event"),
            logging: new ServerLoggingSettings { Files = false }
        );

        paths.ServerLogDirectory.GetFiles().Should().BeEmpty();
    }

    [Test]
    public void A_long_run_keeps_only_its_newest_log_files()
    {
        var paths = CreatePaths();
        var megabyte = new string('x', 1024 * 1024);

        WriteLogs(
            paths,
            log =>
            {
                log.Verbose("verbose event");
                for (var i = 1; i <= 35; i++)
                {
                    log.Debug("event {Number} {Padding}", i, megabyte);
                }
            },
            maxFiles: 4
        );

        var files = paths.ServerLogDirectory.GetFiles();
        files.Should().ContainSingle(f => IsVerboseLog(f));
        files
            .Where(IsDebugLog)
            .Should()
            .HaveCount(2)
            .And.OnlyContain(f => f.Length < 12 * 1024 * 1024)
            .And.Contain(f => f.ReadAllText().Contains("event 35 "));
    }

    [Test]
    public void A_restart_continues_the_log_and_deletes_the_oldest_days()
    {
        var paths = CreatePaths();
        string[] oldDays = ["20260101", "20260102", "20260103"];
        foreach (var day in oldDays)
        {
            paths.ServerLogDirectory.File($"recyclarr-debug-{day}.log").WriteAllText("old");
        }

        WriteLogs(paths, log => log.Debug("first run"), maxFiles: 4);
        WriteLogs(paths, log => log.Debug("second run"), maxFiles: 4);

        var files = paths.ServerLogDirectory.GetFiles();
        files.Should().HaveCount(2).And.Contain(f => f.Name == "recyclarr-debug-20260103.log");
        files
            .MaxBy(f => f.Name, StringComparer.Ordinal)!
            .ReadAllText()
            .Should()
            .Contain("first run")
            .And.Contain("second run");
    }

    private static bool IsDebugLog(IFileInfo file) =>
        file.Name.StartsWith("recyclarr-debug-", StringComparison.Ordinal);

    private static bool IsVerboseLog(IFileInfo file) =>
        file.Name.StartsWith("recyclarr-verbose-", StringComparison.Ordinal);

    private AppPaths CreatePaths()
    {
        var paths = new AppPaths(
            _root.SubDirectory("config"),
            _root.SubDirectory("data"),
            _root.SubDirectory("state")
        );
        paths.CreateWritableDirectories();
        return paths;
    }

    private static void WriteLogs(
        IAppPaths paths,
        Action<ILogger> write,
        ServerMode mode = ServerMode.Persistent,
        ServerLoggingSettings? logging = null,
        int maxFiles = 20
    )
    {
        var settings = Options.Create(new ServerSettings { Logging = logging ?? new() });

        using var serverLogger = new ServerLogger(
            new Lazy<IAppPaths>(paths),
            new LoggingLevelSwitch(LogEventLevel.Fatal),
            mode,
            settings,
            Options.Create(new LogJanitorSettings { MaxFiles = maxFiles }),
            new ConfigurationBuilder().Build()
        );

        serverLogger.Reload();
        write(serverLogger);
    }

    private static InvalidOperationException CreateThrownException()
    {
        try
        {
            throw new InvalidOperationException("boom");
        }
        catch (InvalidOperationException e)
        {
            return e;
        }
    }
}
