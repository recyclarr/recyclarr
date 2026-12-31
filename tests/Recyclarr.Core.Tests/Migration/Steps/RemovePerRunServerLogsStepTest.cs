using System.IO.Abstractions;
using Recyclarr.Migration.Steps;
using Recyclarr.Platform;

namespace Recyclarr.Core.Tests.Migration.Steps;

internal sealed class RemovePerRunServerLogsStepTest
{
    private readonly MockFileSystem _fs = new();

    private AppPaths CreatePaths()
    {
        var root = _fs.CurrentDirectory();
        return new AppPaths(
            root.SubDirectory("config"),
            root.SubDirectory("data"),
            root.SubDirectory("state")
        );
    }

    [Test]
    public void Only_log_files_named_by_older_versions_are_deleted()
    {
        var paths = CreatePaths();
        var logs = paths.ServerLogDirectory;
        _fs.AddEmptyFile(logs.File("recyclarr-server_2026-12-24_03-24-41.debug.log"));
        _fs.AddEmptyFile(logs.File("recyclarr-server_2026-12-24_03-24-41.verbose.log"));
        var current = logs.File("recyclarr-debug-20261230.log");
        var savedByUser = logs.File("recyclarr-server_saved.log");
        _fs.AddEmptyFile(current);
        _fs.AddEmptyFile(savedByUser);

        new RemovePerRunServerLogsStep(paths).Run(Substitute.For<ILogger>());

        _fs.AllFiles.Should().BeEquivalentTo(current.FullName, savedByUser.FullName);
    }

    [Test]
    public void A_missing_log_directory_is_ignored()
    {
        var act = () =>
            new RemovePerRunServerLogsStep(CreatePaths()).Run(Substitute.For<ILogger>());

        act.Should().NotThrow();
    }
}
