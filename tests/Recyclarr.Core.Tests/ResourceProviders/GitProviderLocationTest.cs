using System.Diagnostics.CodeAnalysis;
using System.IO.Abstractions;
using Recyclarr.Common;
using Recyclarr.Common.Extensions;
using Recyclarr.Core.TestLibrary;
using Recyclarr.Migration.Steps;
using Recyclarr.Platform;
using Recyclarr.ResourceProviders.Storage;
using static Recyclarr.Core.TestLibrary.GitProviderHarness;

namespace Recyclarr.Core.Tests.ResourceProviders;

// Runs real git against a local origin repository: update, mark-good, and revert depend on git's
// shallow-fetch and ref semantics, which a double cannot reproduce.
[SuppressMessage(
    "Design",
    "CA1001:Types that own disposable fields should be disposable",
    Justification = "TUnit owns the test's lifetime; an [After(Test)] hook disposes the field"
)]
internal sealed class GitProviderLocationTest
{
    private readonly GitProviderHarness _git = new();
    private readonly FileSystem _fs;
    private readonly IDirectoryInfo _root;
    private readonly IDirectoryInfo _origin;
    private readonly AppPaths _paths;
    private readonly GitProviderLocation _sut;

    public GitProviderLocationTest()
    {
        _fs = _git.Fs;
        _root = _git.Root;
        _origin = _git.Origin;
        _paths = _git.Paths;
        _sut = _git.NewLocation();
    }

    private void Commit(string content) => _git.Commit(content);

    private Task<string> ReadCachedFile() => _git.ReadCachedFile();

    private Task<SourceDownloadOutcome> Update() => GitProviderHarness.Update(_sut);

    // Puts v1 in use and marked good.
    private async Task StartWithGoodData()
    {
        Commit("v1");
        await Update();
        await _sut.MarkGoodAsync(CancellationToken.None);
    }

    [After(Test)]
    public void DisposeGit() => _git.Dispose();

    [Test]
    public async Task Update_reports_whether_the_origin_changed()
    {
        Commit("v1");
        (await Update()).Should().Be(SourceDownloadOutcome.Downloaded);
        (await Update()).Should().Be(SourceDownloadOutcome.Unchanged);

        Commit("v2");
        (await Update()).Should().Be(SourceDownloadOutcome.Downloaded);
        (await ReadCachedFile()).Should().Be("v2");
    }

    [Test]
    public async Task Downloaded_data_is_not_visible_until_applied()
    {
        Commit("v1");
        await _sut.DownloadAsync(CancellationToken.None);
        _sut.Roots.Should().BeEmpty();
        await _sut.ApplyAsync(CancellationToken.None);

        Commit("v2");
        await _sut.DownloadAsync(CancellationToken.None);
        (await ReadCachedFile()).Should().Be("v1");
        await _sut.ApplyAsync(CancellationToken.None);
        (await ReadCachedFile()).Should().Be("v2");
    }

    [Test]
    public async Task Damaged_files_are_restored_by_the_next_update()
    {
        await StartWithGoodData();
        _sut.Roots.Single().File("cf.json").Delete();

        await Update();

        (await ReadCachedFile()).Should().Be("v1");
    }

    [Test]
    public async Task Repair_that_cannot_download_keeps_the_previous_data()
    {
        await StartWithGoodData();
        _sut.Roots.Single().SubDirectory(".git").File("HEAD").Delete();
        _origin.DeleteReadOnlyDirectory();

        (await Update()).Should().Be(SourceDownloadOutcome.Failed);

        (await ReadCachedFile()).Should().Be("v1");
    }

    [Test]
    public async Task Repair_that_is_reverted_restores_the_previous_data()
    {
        await StartWithGoodData();
        _sut.Roots.Single().SubDirectory(".git").File("index").Delete();
        Commit("v2");
        await Update();
        (await ReadCachedFile()).Should().Be("v2");

        (await _sut.RevertToGoodAsync(CancellationToken.None)).Should().BeTrue();

        (await ReadCachedFile()).Should().Be("v1");
    }

    [Test]
    [Arguments(1L, false)]
    [Arguments(0L, true)] // no limit
    [Arguments(1024L * 1024, true)]
    public async Task Data_over_its_size_limit_is_replaced(long limitKilobytes, bool kept)
    {
        await StartWithGoodData();
        var marker = _sut.Roots.Single().SubDirectory(".git").File("marker");
        await _fs.File.WriteAllTextAsync(marker.FullName, "old copy");
        Commit("v2");
        var limited = _git.NewLocation(cacheLimit: DataSize.FromKilobytes(limitKilobytes));

        await GitProviderHarness.Update(limited);

        (await ReadCachedFile()).Should().Be("v2");
        _fs.File.Exists(marker.FullName).Should().Be(kept);
    }

    [Test]
    public async Task Git_locks_and_half_written_files_of_a_killed_server_are_recovered()
    {
        await StartWithGoodData();
        var cache = _sut.Roots.Single();
        foreach (var name in new[] { "index.lock", "shallow.lock" })
        {
            await _fs.File.WriteAllTextAsync(cache.SubDirectory(".git").File(name).FullName, "");
        }

        await _fs.File.WriteAllTextAsync(cache.File("cf.json").FullName, "half");

        var partialCopy = cache.Parent!.Parent!.SubDirectory("git-download", "official");
        partialCopy.Create();
        Git(partialCopy, "init", "-q");

        await RecoverAndUpdate();
        _fs.Directory.Exists(partialCopy.FullName).Should().BeFalse();
    }

    [Test]
    [Arguments(false)] // Killed after moving the old data away
    [Arguments(true)] // Killed after moving the new data in
    public async Task Half_done_swap_of_a_killed_server_is_recovered(bool newDataInPlace)
    {
        await StartWithGoodData();
        var cache = _sut.Roots.Single();
        var typeDir = cache.Parent!.Parent!;
        var replaced = typeDir.SubDirectory("git-replaced");
        replaced.Create();
        if (newDataInPlace)
        {
            // Part of the old data is already deleted.
            replaced.SubDirectory("official").Create();
        }
        else
        {
            _fs.Directory.Move(cache.FullName, replaced.SubDirectory("official").FullName);
            _sut.Roots.Should().BeEmpty();
        }

        await RecoverAndUpdate();
        _fs.Directory.Exists(replaced.SubDirectory("official").FullName).Should().BeFalse();
    }

    [Test]
    public async Task Unfinished_first_download_of_an_older_version_is_not_data()
    {
        var cache = _paths.ResourceDirectory.SubDirectory("trash-guides", "git", "official");
        cache.Create();
        Git(cache, "init", "-q");
        await _fs.File.WriteAllTextAsync(cache.File("cf.json").FullName, "half");

        await _sut.RecoverAsync(CancellationToken.None);

        _sut.Roots.Should().BeEmpty();
    }

    // A new server process finds v1 complete, and its next update succeeds.
    private async Task RecoverAndUpdate()
    {
        var restarted = _git.NewLocation();
        await restarted.RecoverAsync(CancellationToken.None);
        (await ReadCachedFile()).Should().Be("v1");

        Commit("v2");
        var outcome = await GitProviderHarness.Update(restarted);
        outcome.Should().Be(SourceDownloadOutcome.Downloaded);
        (await ReadCachedFile()).Should().Be("v2");
    }

    [Test]
    public async Task Revert_restores_the_data_marked_good()
    {
        await StartWithGoodData();
        Commit("v2");
        Commit("v3");
        await Update();

        var reverted = await _sut.RevertToGoodAsync(CancellationToken.None);

        reverted.Should().BeTrue();
        (await ReadCachedFile()).Should().Be("v1");
    }

    [Test]
    public async Task Revert_is_impossible_after_the_data_is_deleted()
    {
        await StartWithGoodData();
        _sut.Roots.Single().DeleteReadOnlyDirectory();
        Commit("v2");
        await Update();

        var reverted = await _sut.RevertToGoodAsync(CancellationToken.None);

        reverted.Should().BeFalse();
        (await ReadCachedFile()).Should().Be("v2");
    }

    [Test]
    public async Task Unreachable_origin_keeps_the_cached_data()
    {
        Commit("v1");
        await Update();
        _origin.DeleteReadOnlyDirectory();

        var outcome = await Update();

        outcome.Should().Be(SourceDownloadOutcome.Failed);
        (await ReadCachedFile()).Should().Be("v1");
    }

    [Test]
    public async Task Unreachable_origin_without_cache_leaves_no_data_behind()
    {
        _origin.DeleteReadOnlyDirectory();

        (await Update()).Should().Be(SourceDownloadOutcome.Failed);

        _sut.Roots.Should().BeEmpty();
    }

    [Test]
    public async Task Symlinks_in_the_origin_are_not_created_in_the_cache()
    {
        await StageSymlink();
        Commit("v1");

        await Update();

        var link = _sut.Roots.Single().File("link");
        link.Exists.Should().BeTrue();
        link.LinkTarget.Should().BeNull();
    }

    [Test]
    public async Task Symlinks_checked_out_by_older_versions_are_removed_by_migration()
    {
        await StageSymlink();
        Commit("v1");
        await Update();
        var cache = _sut.Roots.Single();
        var link = cache.File("link");
        link.Delete();
        Git(cache, "-c", "core.symlinks=true", "reset", "-q", "--hard");
        link.Refresh();
        link.LinkTarget.Should().NotBeNull("the cache must start with a real symlink");

        new RemoveClonedSymlinksStep(_paths).Run(Substitute.For<ILogger>());

        cache.EnumerateFileSystemInfos().Should().NotContain(x => x.LinkTarget != null);
        await Update();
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
        await Update();
        var outside = _root.SubDirectory("outside");
        outside.Create();
        var victim = outside.File("victim.txt");
        await _fs.File.WriteAllTextAsync(victim.FullName, "keep");
        var cache = _sut.Roots.Single();
        var link = cache.SubDirectory("link");
        _fs.Directory.CreateSymbolicLink(link.FullName, outside.FullName);

        // A repository with missing git files is replaced, and deleted once the new one is good.
        cache.SubDirectory(".git").File("index").Delete();
        await Update();
        await _sut.MarkGoodAsync(CancellationToken.None);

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
}
