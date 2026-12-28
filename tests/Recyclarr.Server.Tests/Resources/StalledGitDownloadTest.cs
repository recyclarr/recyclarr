using System.Net;
using System.Net.Sockets;
using Recyclarr.Core.TestLibrary;

namespace Recyclarr.Server.Tests.Resources;

// Cancels real Git while a server holds its connection open without answering, because what Git
// leaves behind when it is stopped cannot be reproduced by a double.
internal sealed class StalledGitDownloadTest : IDisposable
{
    private readonly GitProviderHarness _git = new();

    public void Dispose() => _git.Dispose();

    [Test]
    public async Task Interrupted_first_download_leaves_no_data()
    {
        await CancelStalledDownload();
        _git.NewLocation().Roots.Should().BeEmpty();

        _git.Commit("v1");
        await GitProviderHarness.Update(_git.NewLocation());
        (await _git.ReadCachedFile()).Should().Be("v1");
    }

    [Test]
    public async Task Interrupted_update_keeps_the_previous_data()
    {
        _git.Commit("v1");
        await GitProviderHarness.Update(_git.NewLocation());

        await CancelStalledDownload();
        (await _git.ReadCachedFile()).Should().Be("v1");

        _git.Commit("v2");
        await GitProviderHarness.Update(_git.NewLocation());
        (await _git.ReadCachedFile()).Should().Be("v2");
    }

    private async Task CancelStalledDownload()
    {
        using var server = new TcpListener(IPAddress.Loopback, port: 0);
        server.Start();
        var port = ((IPEndPoint)server.LocalEndpoint).Port;
        var location = _git.NewLocation(new Uri($"http://127.0.0.1:{port}/guides.git"));

        using var cts = new CancellationTokenSource();
        var download = location.DownloadAsync(cts.Token);
        using var connection = await server
            .AcceptTcpClientAsync()
            .WaitAsync(TimeSpan.FromSeconds(30));
        await cts.CancelAsync();

        var act = () => download.WaitAsync(TimeSpan.FromSeconds(30));
        await act.Should().ThrowAsync<OperationCanceledException>();
    }
}
