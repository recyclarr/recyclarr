using Serilog.AspNetCore;
using Serilog.Events;

namespace Recyclarr.Server.Hosting;

/// <summary>
/// Request log policy for requests the client cancelled: a closed tab, a page left while loading,
/// or a fetch the web UI aborted. Such a request ends with a cancellation exception inside the
/// pipeline, which Serilog reports as "responded 500" at error level although no client received
/// an error. This policy logs it at information level with status 499 (client closed request), so
/// error-level request entries mean real server failures. Other exceptions on a cancelled request
/// keep error level, matching what Serilog treats as an abort.
/// </summary>
internal static class RequestLogging
{
    public const int ClientClosedRequest = 499;

    public static void Configure(RequestLoggingOptions options)
    {
        var defaultLevel = options.GetLevel;
        var defaultProperties = options.GetMessageTemplateProperties;

        options.GetLevel = (context, elapsedMs, ex) =>
            IsClientAbort(context, ex)
                ? LogEventLevel.Information
                : defaultLevel(context, elapsedMs, ex);

        options.GetMessageTemplateProperties = (context, path, elapsedMs, statusCode) =>
            defaultProperties(
                context,
                path,
                elapsedMs,
                context.RequestAborted.IsCancellationRequested ? ClientClosedRequest : statusCode
            );
    }

    private static bool IsClientAbort(HttpContext context, Exception? ex) =>
        context.RequestAborted.IsCancellationRequested
        && ex is null or OperationCanceledException or IOException;
}
