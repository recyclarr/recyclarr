using System.Reflection;
using Recyclarr.Server.Features.Server.Get;
using Recyclarr.Server.TestLibrary;

namespace Recyclarr.Server.Tests.Http;

internal sealed class ServerHttpTest : ServerHttpFixture
{
    [Test]
    public async Task Server_reports_the_version_it_was_built_with()
    {
        var built = typeof(ServerResponse)
            .Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()
            ?.InformationalVersion;
        using var client = CreateClient();

        var response = await client.GetFromJsonAsync<ServerResponse>("/api/v1/server");

        built.Should().NotBeNullOrEmpty();
        response!.Version.Should().Be(built);
    }
}
