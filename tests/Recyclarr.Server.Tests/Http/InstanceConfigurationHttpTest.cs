using System.IO.Abstractions;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Recyclarr.Server.Features.Instances.Configuration.QualitySizes.List;

namespace Recyclarr.Server.Tests.Http;

internal sealed class InstanceConfigurationHttpTest : GuideHttpFixture
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    [Before(Test)]
    public void AddGuideAndConfig()
    {
        AddGuideFile(
            "sonarr/quality-size/series.json",
            """
            {
              "trash_id": "qs-series",
              "type": "series",
              "qualities": [
                { "quality": "HDTV-1080p", "min": 5, "preferred": 30, "max": 50 }
              ]
            }
            """
        );
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                sonarr:
                  shows:
                    base_url: http://shows:8989
                    api_key: yaml-secret-key
                    quality_definition:
                      type: series
                    quality_profiles:
                      - name: Own Sizes
                        quality_definition:
                          type: series
                          qualities:
                            - name: HDTV-1080p
                              max: unlimited
                  broken:
                    base_url: http://broken:8989
                """
            )
        );
    }

    private static Uri SizesOf(string name) =>
        new($"/api/v1/instances/{name}/configuration/quality-sizes", UriKind.Relative);

    [Test]
    public async Task Quality_sizes_list_the_guides_and_the_ones_yaml_changes()
    {
        using var client = CreateClient();

        var sizes = await client.GetFromJsonAsync<ListInstanceQualitySizesResponse>(
            SizesOf("SHOWS"),
            Json
        );

        sizes!.Items.Select(x => x.Name).Should().Equal("series", "series");
        sizes.Items[0].Id.Should().Be("qs-series");
        sizes.Items[1].Id.Should().NotBe("qs-series");
        MaxOf(sizes.Items[0]).Should().Be(new SizeValueResponse { Value = 50, GuideValue = 50 });
        MaxOf(sizes.Items[1]).Should().Be(new SizeValueResponse { GuideValue = 50 });

        static SizeValueResponse MaxOf(InstanceQualitySizesResponse sizes) =>
            sizes.Qualities.Should().ContainSingle().Which.Max;
    }

    [Test]
    [Arguments("unknown", HttpStatusCode.NotFound, "instanceNotFound")]
    [Arguments("broken", HttpStatusCode.Conflict, "instanceLeftOut")]
    public async Task Instance_without_a_configuration_in_use_is_refused(
        string name,
        HttpStatusCode status,
        string code
    )
    {
        using var client = CreateClient();

        var response = await client.GetAsync(SizesOf(name));
        var body = await response.Content.ReadAsStringAsync();

        response.StatusCode.Should().Be(status);
        body.Should().Contain($"\"code\":\"{code}\"");
    }
}
