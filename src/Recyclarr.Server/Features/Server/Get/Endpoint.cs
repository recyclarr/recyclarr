using FastEndpoints;
using Recyclarr.Server.Hosting;

namespace Recyclarr.Server.Features.Server.Get;

internal sealed class Endpoint : EndpointWithoutRequest<ServerResponse>
{
    public override void Configure()
    {
        Get("/server");

        Description(b => b.WithTags("Server"));
        Summary(s =>
        {
            s.Summary = "Get server information";
            s.Description = "Returns facts about the running server, such as its version.";
            s.Responses[200] = "The server's information.";
        });
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        await Send.ResponseAsync(
            new ServerResponse { Version = ServerVersion.Informational },
            200,
            ct
        );
    }
}
