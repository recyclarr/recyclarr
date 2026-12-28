using System.Diagnostics.CodeAnalysis;
using System.IO.Abstractions;
using System.Net;
using System.Net.Sockets;
using Recyclarr.Core.TestLibrary;

namespace Recyclarr.Server.Tests.Resources;

// Cancels real Git while a server holds its connection open, because what Git leaves behind when it
// is stopped cannot be reproduced by a double.
[SuppressMessage(
    "Design",
    "CA1001:Types that own disposable fields should be disposable",
    Justification = "TUnit owns the test's lifetime; an [After(Test)] hook disposes the field"
)]
internal sealed class StalledGitDownloadTest
{
    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(30);

    private readonly GitProviderHarness _git = new();

    [After(Test)]
    public void DisposeGit() => _git.Dispose();

    [Test]
    public async Task Interrupted_first_download_leaves_no_data()
    {
        using var server = new TcpListener(IPAddress.Loopback, port: 0);
        server.Start();
        var connected = server.AcceptTcpClientAsync();
        await CancelDownload(new Uri($"http://{server.LocalEndpoint}/guides.git"), connected);
        using var connection = await connected;
        _git.NewLocation().Roots.Should().BeEmpty();

        _git.Commit("v1");
        await GitProviderHarness.Update(_git.NewLocation());
        (await _git.ReadCachedFile()).Should().Be("v1");
    }

    // Git locks the repository once commits arrive. A lock left behind would fail every later
    // update.
    [Test]
    public async Task Update_interrupted_during_the_transfer_does_not_block_the_next_one()
    {
        _git.Commit("v1");
        await GitProviderHarness.Update(_git.NewLocation());
        _git.Commit("v2");

        await using var server = await StallingGitServer.Start(_git.Origin.FullName);
        var repository = _git.NewLocation().Roots.Single().SubDirectory(".git");
        using var watcher = new FileSystemWatcher(repository.FullName, "shallow.lock");
        var locked = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        watcher.Created += (_, _) => locked.TrySetResult();
        watcher.EnableRaisingEvents = true;

        await CancelDownload(server.CloneUrl, locked.Task);
        (await _git.ReadCachedFile()).Should().Be("v1");

        await GitProviderHarness.Update(_git.NewLocation());
        (await _git.ReadCachedFile()).Should().Be("v2");
    }

    private async Task CancelDownload(Uri cloneUrl, Task stalled)
    {
        using var cts = new CancellationTokenSource();
        var download = _git.NewLocation(cloneUrl).DownloadAsync(cts.Token);
        await stalled.WaitAsync(Limit);
        await cts.CancelAsync();

        var act = () => download.WaitAsync(Limit);
        await act.Should().ThrowAsync<OperationCanceledException>();
    }
}
