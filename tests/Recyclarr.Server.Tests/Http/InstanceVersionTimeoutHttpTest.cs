using System.IO.Abstractions;
using System.Text.Json;
using System.Text.Json.Serialization;
using Autofac;
using Microsoft.Extensions.Time.Testing;
using Recyclarr.Compatibility;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Instances.Get;
using Recyclarr.Server.TestLibrary;

namespace Recyclarr.Server.Tests.Http;

// A service that accepts the connection and never answers must not keep a page waiting. The limit
// runs on the server's clock, which the silent service advances.
internal sealed class InstanceVersionTimeoutHttpTest : ServerHttpFixture
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        var time = new FakeTimeProvider();
        builder.RegisterInstance(time).As<TimeProvider>();
        builder.RegisterInstance(new SilentService(time)).As<IServiceInformation>();
    }

    [Test]
    public async Task Get_stops_waiting_for_a_silent_service_after_ten_seconds()
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  movies:
                    base_url: http://movies:7878
                    api_key: asdf
                """
            )
        );
        using var client = CreateClient();

        var instance = await client.GetFromJsonAsync<InstanceDetailResponse>(
            new Uri("/api/v1/instances/movies", UriKind.Relative),
            Json
        );

        instance!.Name.Should().Be("movies");
        instance.ServiceVersion.Should().BeNull();
        instance.ServiceFailure.Should().Be(InstanceFailureCategory.ServiceUnavailable);
    }

    // Lets ten seconds pass on the server's clock during each call, and answers none of them.
    private sealed class SilentService(FakeTimeProvider time) : IServiceInformation
    {
        public Task<Version> GetVersion(CancellationToken ct) => NeverAnswer<Version>(ct);

        public Task<string> GetAppName(CancellationToken ct) => NeverAnswer<string>(ct);

        private async Task<T> NeverAnswer<T>(CancellationToken ct)
        {
            var answer = new TaskCompletionSource<T>(
                TaskCreationOptions.RunContinuationsAsynchronously
            );
            await using var registration = ct.Register(() => answer.TrySetCanceled(ct));
            time.Advance(TimeSpan.FromSeconds(10));
            return await answer.Task;
        }
    }
}
