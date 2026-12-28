using CliWrap;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;

namespace Recyclarr.Server.Tests.Resources;

/// <summary>
/// Serves one repository over Git's HTTP protocol, but never sends the last byte of the commits. A
/// fetch from it stops partway through the transfer, while Git holds its lock files.
/// </summary>
internal sealed class StallingGitServer : IAsyncDisposable
{
    private readonly WebApplication _app;

    private StallingGitServer(WebApplication app) => _app = app;

    public Uri CloneUrl => new($"{_app.Urls.Single()}/guides.git");

    public static async Task<StallingGitServer> Start(string repository)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        var app = builder.Build();
        app.MapGet("/guides.git/info/refs", context => Advertise(context, repository));
        app.MapPost("/guides.git/git-upload-pack", context => Send(context, repository));
        await app.StartAsync();
        return new StallingGitServer(app);
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    private static async Task Advertise(HttpContext context, string repository)
    {
        var refs = await UploadPack(context, "--advertise-refs", repository);
        context.Response.ContentType = "application/x-git-upload-pack-advertisement";
        await context.Response.WriteAsync("001e# service=git-upload-pack\n0000");
        await context.Response.Body.WriteAsync(refs);
    }

    private static async Task Send(HttpContext context, string repository)
    {
        var answer = await UploadPack(context, repository);
        context.Response.ContentType = "application/x-git-upload-pack-result";
        if (answer.AsSpan().IndexOf("PACK"u8) < 0)
        {
            await context.Response.Body.WriteAsync(answer);
            return;
        }

        await context.Response.Body.WriteAsync(answer.AsMemory(..^1));
        await context.Response.Body.FlushAsync();
        await new TaskCompletionSource().Task.WaitAsync(context.RequestAborted);
    }

    private static async Task<byte[]> UploadPack(HttpContext context, params string[] arguments)
    {
        using var output = new MemoryStream();
        await Cli.Wrap("git")
            .WithArguments(["upload-pack", "--stateless-rpc", .. arguments])
            .WithStandardInputPipe(PipeSource.FromStream(context.Request.Body))
            .WithStandardOutputPipe(PipeTarget.ToStream(output))
            .ExecuteAsync(context.RequestAborted);
        return output.ToArray();
    }
}
