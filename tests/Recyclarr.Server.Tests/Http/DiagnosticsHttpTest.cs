using System.IO.Abstractions;
using System.Text.Json;
using System.Text.Json.Serialization;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Diagnostics.List;
using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.TestLibrary;

namespace Recyclarr.Server.Tests.Http;

internal sealed class DiagnosticsHttpTest : ServerHttpFixture
{
    private static readonly Uri Diagnostics = new("/api/v1/diagnostics", UriKind.Relative);

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    private static Task<ListDiagnosticsResponse?> List(HttpClient client) =>
        client.GetFromJsonAsync<ListDiagnosticsResponse>(Diagnostics, JsonOptions);

    [Test]
    public async Task Server_without_problems_lists_no_diagnostics()
    {
        using var client = CreateClient();

        var response = await List(client);

        response!.Diagnostics.Should().BeEmpty();
    }

    [Test]
    public async Task Removed_v8_variable_is_listed_on_every_request()
    {
        Env.Set("CRON_SCHEDULE", "0 4 * * *");
        using var client = CreateClient();

        var first = await List(client);
        var second = await List(client);

        var diagnostic = first!.Diagnostics.Should().ContainSingle().Which;
        diagnostic.Id.Should().Be("environmentVariableRemoved:CRON_SCHEDULE");
        diagnostic.Code.Should().Be("environmentVariableRemoved");
        diagnostic.Severity.Should().Be(OutcomeSeverity.Warning);
        diagnostic.Message.Should().Contain("CRON_SCHEDULE").And.Contain("server.schedule.cron");
        second!.Diagnostics.Should().ContainSingle().Which.Id.Should().Be(diagnostic.Id);
    }

    [Test]
    public async Task Removed_v8_variable_links_its_upgrade_guide_apart_from_the_message()
    {
        Env.Set("CRON_SCHEDULE", "0 4 * * *");
        using var client = CreateClient();

        var diagnostic = (await List(client))!.Diagnostics.Should().ContainSingle().Which;

        diagnostic.Message.Should().NotContain("https://");
        diagnostic
            .Links.Should()
            .BeEquivalentTo([
                Link(
                    "v9.0 upgrade guide",
                    "https://recyclarr.dev/guide/upgrade-guide/v9.0/#cron-schedule"
                ),
            ]);
    }

    [Test]
    public async Task Deprecated_config_property_links_its_upgrade_guide_apart_from_the_message()
    {
        AddConfig("replace_existing_custom_formats: true");
        using var client = CreateClient();

        var diagnostic = (await List(client))!.Diagnostics.Should().ContainSingle().Which;

        diagnostic.Code.Should().Be("configPropertyDeprecated");
        diagnostic.Message.Should().NotContain("https://");
        diagnostic
            .Links.Should()
            .BeEquivalentTo([
                Link(
                    "v8.0 upgrade guide",
                    "https://recyclarr.dev/guide/upgrade-guide/v8.0/#replace-existing-removed"
                ),
            ]);
    }

    [Test]
    public async Task Renamed_config_property_links_its_upgrade_guide_from_the_unreadable_file()
    {
        AddConfig(
            """
            custom_formats:
                  - trash_ids: [aabbccdd]
                    quality_profiles:
                      - name: HD
            """
        );
        using var client = CreateClient();

        var diagnostic = (await List(client))!.Diagnostics.Should().ContainSingle().Which;

        diagnostic.Code.Should().Be("configFileUnreadable");
        diagnostic.Message.Should().NotContain("https://");
        diagnostic
            .Links.Should()
            .BeEquivalentTo([
                Link(
                    "v8.0 upgrade guide",
                    "https://recyclarr.dev/guide/upgrade-guide/v8.0/#assign-scores-to"
                ),
            ]);
    }

    private void AddConfig(string instanceYaml) =>
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                $"""
                radarr:
                  movies:
                    base_url: http://movies:7878
                    api_key: asdf
                    {instanceYaml}
                """
            )
        );

    private static DocumentationLinkResponse Link(string title, string url) =>
        new() { Title = title, Url = new Uri(url) };
}
