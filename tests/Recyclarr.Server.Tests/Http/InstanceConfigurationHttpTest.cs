using System.IO.Abstractions;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Autofac;
using NSubstitute.ExceptionExtensions;
using Recyclarr.Compatibility;
using Recyclarr.Compatibility.Sonarr;
using Recyclarr.Server.Api;
using Recyclarr.Server.Features.Instances.Configuration.Get;
using Recyclarr.Server.Features.Instances.Configuration.QualitySizes.List;
using Recyclarr.Server.Features.Instances.Create;
using Recyclarr.TrashGuide;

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
                    include:
                      - config: formats.yml
                  broken:
                    base_url: http://broken:8989
                """
            )
        );
        AddGuideFile(
            "sonarr/cf/repack.json",
            """
            { "trash_id": "cf-repack", "name": "Repack", "trash_scores": { "default": 5 } }
            """
        );
        Fs.AddFile(
            Paths.YamlIncludeDirectory.File("formats.yml"),
            new MockFileData(
                """
                custom_formats:
                  - trash_ids: [cf-repack, cf-unknown]
                    assign_scores_to:
                      - name: Own Sizes
                        score: 7
                """
            )
        );
        _service.GetAppName(default).ReturnsForAnyArgs("Sonarr");
        ServiceRunsVersion("4.0.20.3012");
    }

    private readonly IServiceInformation _service = Substitute.For<IServiceInformation>();
    private readonly ISonarrCapabilityFetcher _capabilities =
        Substitute.For<ISonarrCapabilityFetcher>();

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        builder.RegisterInstance(_service).As<IServiceInformation>();
        builder.RegisterInstance(_capabilities).As<ISonarrCapabilityFetcher>();
    }

    private void ServiceRunsVersion(string version)
    {
        _service.GetVersion(default).ReturnsForAnyArgs(new Version(version));
        _capabilities
            .GetCapabilities(default)
            .ReturnsForAnyArgs(new SonarrCapabilities(new Version(version)));
    }

    private static Uri ConfigurationOf(string name) =>
        new($"/api/v1/instances/{name}/configuration", UriKind.Relative);

    private static Uri SizesOf(string name) =>
        new($"/api/v1/instances/{name}/configuration/quality-sizes", UriKind.Relative);

    private static async Task<InstanceConfigurationResponse> Get(HttpClient client, string name) =>
        (
            await client.GetFromJsonAsync<InstanceConfigurationResponse>(
                ConfigurationOf(name),
                Json
            )
        )!;

    [Test]
    public async Task Configuration_has_included_settings_and_skipped_entries_but_no_key()
    {
        using var client = CreateClient();

        var configuration = await Get(client, "SHOWS");
        var body = await client.GetStringAsync(ConfigurationOf("shows"));

        configuration
            .CustomFormats.Should()
            .BeEquivalentTo([
                new ConfiguredCustomFormatResponse
                {
                    TrashId = "cf-repack",
                    Name = "Repack",
                    UsedBy =
                    [
                        new CustomFormatProfileResponse
                        {
                            Profile = "Own Sizes",
                            Score = 7,
                            GuideScore = 5,
                            Sources = [new CustomFormatSourceResponse { Kind = "individual" }],
                        },
                    ],
                },
                new ConfiguredCustomFormatResponse
                {
                    TrashId = "cf-unknown",
                    SkipReason = "customFormatReferenceMismatch",
                    UsedBy =
                    [
                        new CustomFormatProfileResponse
                        {
                            Profile = "Own Sizes",
                            Score = 7,
                            Sources = [new CustomFormatSourceResponse { Kind = "individual" }],
                        },
                    ],
                },
            ]);
        body.Should().NotContain("yaml-secret-key").And.NotContainEquivalentOf("apiKey");
    }

    [Test]
    [Arguments("4.0.20.3012", "default", "qualityProfileQualityDefinitionIgnored")]
    [Arguments("5.0.0.2569", "profile", null)]
    public async Task Profile_sizes_follow_the_version_and_are_in_the_quality_sizes_list(
        string version,
        string source,
        string? skipReason
    )
    {
        ServiceRunsVersion(version);
        using var client = CreateClient();

        var configuration = await Get(client, "shows");
        var listed = await client.GetFromJsonAsync<ListInstanceQualitySizesResponse>(
            SizesOf("shows"),
            Json
        );

        var sizes = configuration.QualityProfiles.Should().ContainSingle().Which.QualitySizes;
        sizes.Should().BeEquivalentTo(new { Source = source, SkipReason = skipReason });
        listed!
            .Items.Select(x => x.Id)
            .Should()
            .Contain([sizes!.Id!, configuration.DefaultQualitySizes!.Id]);
    }

    [Test]
    public async Task Service_that_does_not_answer_leaves_only_profile_sizes_unknown()
    {
        _service.GetAppName(default).ThrowsAsyncForAnyArgs(new HttpRequestException("refused"));
        using var client = CreateClient();

        var configuration = await Get(client, "shows");

        configuration
            .QualityProfiles.Should()
            .ContainSingle()
            .Which.QualitySizes.Should()
            .Be(
                new ProfileQualitySizesResponse
                {
                    UnknownReason = InstanceFailureCategory.ServiceUnavailable,
                }
            );
        configuration.DefaultQualitySizes!.Id.Should().Be("qs-series");
        configuration.CustomFormats.Should().HaveCount(2);
    }

    [Test]
    public async Task Rejected_change_shows_the_configuration_still_in_use()
    {
        using var client = CreateClient();
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                sonarr:
                  shows:
                    base_url: http://shows:8989
                    api_key: ''
                """
            )
        );
        // Reading the list picks up the edit.
        await client.GetAsync(new Uri("/api/v1/instances", UriKind.Relative));

        var configuration = await Get(client, "shows");

        configuration.QualityProfiles.Should().ContainSingle().Which.Name.Should().Be("Own Sizes");
    }

    [Test]
    public async Task Added_api_instance_has_nothing_set()
    {
        using var client = CreateClient();
        await client.PostAsJsonAsync(
            new Uri("/api/v1/instances", UriKind.Relative),
            new CreateInstanceRequest
            {
                Name = "added",
                Service = SupportedServices.Sonarr,
                BaseUrl = "http://added:8989",
                ApiKey = "stored-secret-key",
            },
            Json
        );

        var configuration = await Get(client, "added");

        configuration.QualityProfiles.Should().BeEmpty();
        configuration.CustomFormats.Should().BeEmpty();
        configuration.DefaultQualitySizes.Should().BeNull();
        configuration.MediaManagement.PropersAndRepacks.Should().BeNull();
        configuration
            .MediaManagement.Naming.Should()
            .HaveCount(6)
            .And.AllSatisfy(x => x.Value.Should().BeNull());
    }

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

        foreach (var address in new[] { ConfigurationOf(name), SizesOf(name) })
        {
            var response = await client.GetAsync(address);
            var body = await response.Content.ReadAsStringAsync();

            response.StatusCode.Should().Be(status);
            body.Should().Contain($"\"code\":\"{code}\"");
        }
    }
}
