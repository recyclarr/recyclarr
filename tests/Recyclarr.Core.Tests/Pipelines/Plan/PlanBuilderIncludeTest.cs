using System.IO.Abstractions;
using Recyclarr.Config.Models;
using Recyclarr.Config.Parsing;

namespace Recyclarr.Core.Tests.Pipelines.Plan;

internal sealed class PlanBuilderIncludeTest : PlanBuilderTestBase
{
    // The guide supplies the profile's name, so only planning can tell that a trash_id in one file
    // and a name in the other mean the same profile.
    [Test]
    [Arguments("trash_id: guide-profile", "trash_id: guide-profile")]
    [Arguments("trash_id: guide-profile", "name: Guide Profile")]
    [Arguments("name: Guide Profile", "trash_id: guide-profile")]
    public void Instance_score_wins_however_each_file_names_the_profile(
        string includeProfile,
        string instanceProfile
    )
    {
        var scores = PlanScores(
            $$"""
                  - { trash_ids: [cf1], assign_scores_to: [{ {{instanceProfile}}, score: 500 }] }
            """,
            $$"""
            custom_formats:
              - { trash_ids: [cf1], assign_scores_to: [{ {{includeProfile}}, score: 100 }] }
            """
        );

        scores.Should().ContainKey("cf1").WhoseValue.Should().Be(500);
    }

    // cf2 shares the first include's profile and score, and the instance's own custom format makes
    // the already merged includes merge again.
    [Test]
    [Arguments("trash_id: guide-profile", "name: Guide Profile")]
    [Arguments("name: Guide Profile", "trash_id: guide-profile")]
    public void Later_include_score_wins_when_the_instance_scores_other_custom_formats(
        string firstProfile,
        string secondProfile
    )
    {
        var scores = PlanScores(
            """
                  - { trash_ids: [cf3], assign_scores_to: [{ name: Guide Profile, score: 300 }] }
            """,
            $$"""
            custom_formats:
              - { trash_ids: [cf1], assign_scores_to: [{ {{firstProfile}}, score: 100 }] }
            """,
            $$"""
            custom_formats:
              - { trash_ids: [cf2], assign_scores_to: [{ {{firstProfile}}, score: 100 }] }
              - { trash_ids: [cf1], assign_scores_to: [{ {{secondProfile}}, score: 200 }] }
            """
        );

        scores
            .Should()
            .BeEquivalentTo(
                new Dictionary<string, int>
                {
                    ["cf1"] = 200,
                    ["cf2"] = 100,
                    ["cf3"] = 300,
                }
            );
    }

    private Dictionary<string, int> PlanScores(
        string instanceCustomFormats,
        params string[] includes
    )
    {
        var guide = new GuideResourceTestData(Fs, Guide.Files);
        guide.AddCustomFormatWithScores("CF One", "cf1", ("default", 1));
        guide.AddCustomFormatWithScores("CF Two", "cf2", ("default", 1));
        guide.AddCustomFormatWithScores("CF Three", "cf3", ("default", 1));
        guide.AddQualityProfile("guide-profile", "Guide Profile", ("HDTV-1080p", true, null));

        foreach (var (index, include) in includes.Index())
        {
            Fs.AddFile(
                Paths.YamlIncludeDirectory.File($"include{index}.yml"),
                new MockFileData(include)
            );
        }

        var includeList = string.Join(
            ", ",
            includes.Select((_, index) => $"{{ config: include{index}.yml }}")
        );
        IFileInfo configFile = Fs.CurrentDirectory().File("config.yml");
        Fs.AddFile(
            configFile,
            new MockFileData(
                $$"""
                radarr:
                  movies:
                    base_url: http://movies:7878
                    api_key: asdf
                    include: [{{includeList}}]
                    quality_profiles:
                      - trash_id: guide-profile
                    custom_formats:
                {{instanceCustomFormats}}
                """
            )
        );

        var loaded = Resolve<ConfigurationLoader>().Load(configFile).Should().ContainSingle().Which;
        var config = loaded
            .Yaml.Should()
            .BeOfType<RadarrConfigYaml>()
            .Which.ToRadarrConfiguration(loaded.InstanceName, new YamlInstanceSource(configFile));

        return CreatePlanBuilder(config)
            .Build()
            .QualityProfiles.Should()
            .ContainSingle()
            .Which.CfScores.ToDictionary(x => x.CustomFormat.Resource.TrashId, x => x.Score);
    }
}
