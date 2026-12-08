using Microsoft.AspNetCore.Http;
using Recyclarr.Server.Hosting;
using Serilog.AspNetCore;
using Serilog.Events;

namespace Recyclarr.Server.Tests.Hosting;

/// <summary>
/// Error-level request log entries must mean server failures, so a request the client cancelled is
/// not logged as one.
/// </summary>
internal sealed class RequestLoggingTest
{
    private readonly RequestLoggingOptions _options = new();

    public RequestLoggingTest()
    {
        RequestLogging.Configure(_options);
    }

    [Test]
    public void Cancelled_request_is_logged_as_client_closed()
    {
        using var aborted = new CancellationTokenSource();
        aborted.Cancel();
        var context = new DefaultHttpContext { RequestAborted = aborted.Token };

        var level = _options.GetLevel(context, 1, new OperationCanceledException());

        level.Should().Be(LogEventLevel.Information);
        StatusCodeOf(context, 500).Should().Be(499);
    }

    [Test]
    public void Failed_request_is_logged_as_error()
    {
        var context = new DefaultHttpContext();

        var level = _options.GetLevel(context, 1, new InvalidOperationException());

        level.Should().Be(LogEventLevel.Error);
        StatusCodeOf(context, 500).Should().Be(500);
    }

    private object? StatusCodeOf(HttpContext context, int statusCode) =>
        _options
            .GetMessageTemplateProperties(context, "/api", 1, statusCode)
            .Should()
            .ContainSingle(p => p.Name == "StatusCode")
            .Which.Value.Should()
            .BeOfType<ScalarValue>()
            .Which.Value;
}
