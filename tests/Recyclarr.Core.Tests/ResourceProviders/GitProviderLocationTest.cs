using System.Diagnostics;
using System.IO.Abstractions;
using Recyclarr.Common.Extensions;
using Recyclarr.Migration.Steps;
using Recyclarr.Platform;
using Recyclarr.Repo;
using Recyclarr.ResourceProviders.Infrastructure;
using Recyclarr.ResourceProviders.Storage;
using Recyclarr.Settings.Models;
using Recyclarr.VersionControl;

namespace Recyclarr.Core.Tests.ResourceProviders;

// Runs real git against a local origin repository: update, mark-good, and revert depend on git's
// shallow-fetch and ref semantics, which a double cannot reproduce.
internal sealed class GitProviderLocationTest
{
    private readonly FileSystem _fs = new();
    private IDirectoryInfo _root = null!;
    private IDirectoryInfo _origin = null!;
    private AppPaths _paths = null!;
    private GitProviderLocation _sut = null!;

    [Before(Test)]
    public void SetUp()
    {
        _root = _fs.DirectoryInfo.New(Directory.CreateTempSubdirectory("recyclarr-git-").FullName);
        _origin = _root.SubDirectory("origin");
        _origin.Create();
        Git(_origin, "init", "-q", "-b", "master");

        var log = Substitute.For<ILogger>();
        var gitPath = Substitute.For<IGitPath>();
        gitPath.Path.Returns("git");
        IGitRepository RepoFactory(IDirectoryInfo dir) => new GitRepository(log, gitPath, dir);

        var data = _root.SubDirectory("data");
        _paths = new AppPaths(data, data, data.SubDirectory("state"));
        _sut = new GitProviderLocation(
            new GitResourceProvider
            {
                Name = "official",
                Type = "trash-guides",
                CloneUrl = new Uri(_origin.FullName),
                Reference = "master",
            },
            Substitute.For<IProviderTypeStrategy>(),
            _paths,
            new RepoUpdater(log, RepoFactory),
            RepoFactory,
            log
        );
    }

    [After(Test)]
    public void TearDown()
    {
        _root.DeleteReadOnlyDirectory();
    }

    private Task<string> ReadCachedFile() =>
        _fs.File.ReadAllTextAsync(_sut.Roots.Single().File("cf.json").FullName);

    [Test]
    public async Task Update_reports_whether_the_origin_changed()
    {
        Commit("v1");
        (await _sut.UpdateAsync(CancellationToken.None)).Should().Be(SourceUpdateOutcome.Updated);
        (await _sut.UpdateAsync(CancellationToken.None)).Should().Be(SourceUpdateOutcome.Unchanged);

        Commit("v2");
        (await _sut.UpdateAsync(CancellationToken.None)).Should().Be(SourceUpdateOutcome.Updated);
        (await ReadCachedFile()).Should().Be("v2");
    }

    [Test]
    public async Task Revert_restores_the_data_marked_good()
    {
        Commit("v1");
        await _sut.UpdateAsync(CancellationToken.None);
        await _sut.MarkGoodAsync(CancellationToken.None);
        Commit("v2");
        Commit("v3");
        await _sut.UpdateAsync(CancellationToken.None);

        var reverted = await _sut.RevertToGoodAsync(CancellationToken.None);

        reverted.Should().BeTrue();
        (await ReadCachedFile()).Should().Be("v1");
    }

    [Test]
    public async Task Revert_is_impossible_after_the_cache_is_rebuilt()
    {
        Commit("v1");
        await _sut.UpdateAsync(CancellationToken.None);
        await _sut.MarkGoodAsync(CancellationToken.None);
        _sut.Roots.Single().DeleteReadOnlyDirectory();
        Commit("v2");
        await _sut.UpdateAsync(CancellationToken.None);

        var reverted = await _sut.RevertToGoodAsync(CancellationToken.None);

        reverted.Should().BeFalse();
        (await ReadCachedFile()).Should().Be("v2");
    }

    [Test]
    public async Task Unreachable_origin_keeps_the_cached_data()
    {
        Commit("v1");
        await _sut.UpdateAsync(CancellationToken.None);
        _origin.DeleteReadOnlyDirectory();

        var outcome = await _sut.UpdateAsync(CancellationToken.None);

        outcome.Should().Be(SourceUpdateOutcome.FailedUsingCache);
        (await ReadCachedFile()).Should().Be("v1");
    }

    [Test]
    public async Task Unreachable_origin_without_cache_leaves_no_data_behind()
    {
        _origin.DeleteReadOnlyDirectory();

        var act = () => _sut.UpdateAsync(CancellationToken.None);

        await act.Should().ThrowAsync<InvalidOperationException>();
        _sut.Roots.Should().BeEmpty();
    }

    [Test]
    public async Task Symlinks_in_the_origin_are_not_created_in_the_cache()
    {
        await StageSymlink();
        Commit("v1");

        await _sut.UpdateAsync(CancellationToken.None);

        var link = _sut.Roots.Single().File("link");
        link.Exists.Should().BeTrue();
        link.LinkTarget.Should().BeNull();
    }

    [Test]
    public async Task Symlinks_checked_out_by_older_versions_are_removed_by_migration()
    {
        await StageSymlink();
        Commit("v1");
        await _sut.UpdateAsync(CancellationToken.None);
        var cache = _sut.Roots.Single();
        var link = cache.File("link");
        link.Delete();
        Git(cache, "-c", "core.symlinks=true", "reset", "-q", "--hard");
        link.Refresh();
        link.LinkTarget.Should().NotBeNull("the cache must start with a real symlink");

        new RemoveClonedSymlinksStep(_paths).Run(Substitute.For<ILogger>());

        cache.EnumerateFileSystemInfos().Should().NotContain(x => x.LinkTarget != null);
        await _sut.UpdateAsync(CancellationToken.None);
        link.Refresh();
        link.Exists.Should().BeTrue("the next update must accept the cleaned cache");
        link.LinkTarget.Should().BeNull();
    }

    [Test]
    public void Symlinks_in_the_pre_v8_cache_location_are_removed_by_migration()
    {
        var outside = _root.SubDirectory("outside");
        outside.Create();
        var oldClone = _paths.ConfigDirectory.SubDirectory(
            "cache",
            "resources",
            "trash-guides",
            "git",
            "official"
        );
        oldClone.Create();
        _fs.Directory.CreateSymbolicLink(oldClone.SubDirectory("link").FullName, outside.FullName);

        new RemoveClonedSymlinksStep(_paths).Run(Substitute.For<ILogger>());

        oldClone.EnumerateFileSystemInfos().Should().BeEmpty();
        _fs.Directory.Exists(outside.FullName).Should().BeTrue();
    }

    [Test]
    public async Task Deleting_the_cache_leaves_symlink_targets_intact()
    {
        Commit("v1");
        await _sut.UpdateAsync(CancellationToken.None);
        var outside = _root.SubDirectory("outside");
        outside.Create();
        var victim = outside.File("victim.txt");
        await _fs.File.WriteAllTextAsync(victim.FullName, "keep");
        var cache = _sut.Roots.Single();
        var link = cache.SubDirectory("link");
        _fs.Directory.CreateSymbolicLink(link.FullName, outside.FullName);

        // A repository with missing git files is deleted and cloned again.
        cache.SubDirectory(".git").File("index").Delete();
        await _sut.UpdateAsync(CancellationToken.None);

        _fs.Directory.Exists(link.FullName).Should().BeFalse();
        (await _fs.File.ReadAllTextAsync(victim.FullName)).Should().Be("keep");
    }

    // Added through the index because creating a real symlink needs extra rights on Windows.
    private async Task StageSymlink()
    {
        var target = _origin.File("target.txt").FullName;
        await _fs.File.WriteAllTextAsync(target, "../../outside");
        var blob = Git(_origin, "hash-object", "-w", "target.txt");
        Git(_origin, "update-index", "--add", "--cacheinfo", $"120000,{blob},link");
    }

    private void Commit(string content)
    {
        _fs.File.WriteAllText(_origin.File("cf.json").FullName, content);
        Git(_origin, "add", "cf.json");
        Git(
            _origin,
            "-c",
            "user.name=test",
            "-c",
            "user.email=test@test",
            "commit",
            "-q",
            "-m",
            content
        );
    }

    private static string Git(IDirectoryInfo workDir, params string[] args)
    {
        var info = new ProcessStartInfo("git")
        {
            WorkingDirectory = workDir.FullName,
            RedirectStandardOutput = true,
        };
        foreach (var arg in args)
        {
            info.ArgumentList.Add(arg);
        }

        using var process = Process.Start(info) ?? throw new InvalidOperationException("git");
        var output = process.StandardOutput.ReadToEnd();
        process.WaitForExit();
        process.ExitCode.Should().Be(0, $"git {string.Join(' ', args)} must succeed");
        return output.Trim();
    }
}
