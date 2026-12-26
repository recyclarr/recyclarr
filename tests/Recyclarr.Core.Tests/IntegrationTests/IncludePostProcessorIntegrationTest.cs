using System.IO.Abstractions;
using Autofac;
using Recyclarr.Config.Parsing;
using Recyclarr.Config.Parsing.PostProcessing;
using Recyclarr.Config.Parsing.PostProcessing.ConfigMerging;

namespace Recyclarr.Core.Tests.IntegrationTests;

internal sealed class IncludePostProcessorIntegrationTest : CoreIntegrationTestFixture
{
    private readonly ILogger _log = Substitute.For<ILogger>();

    protected override void RegisterStubsAndMocks(ContainerBuilder builder)
    {
        base.RegisterStubsAndMocks(builder);
        builder.RegisterInstance(_log).As<ILogger>();
    }

    [Test]
    public void No_change_when_no_includes()
    {
        var sut = Resolve<IncludePostProcessor>();

        var config = new RootConfigYaml
        {
            Radarr = new Dictionary<string, RadarrConfigYaml?>
            {
                ["service1"] = new() { ApiKey = "asdf", BaseUrl = "fdsa" },
            },
        };

        var result = sut.Process(config);

        result.Should().BeEquivalentTo(config);
    }

    [Test]
    public void Throw_when_unable_to_parse()
    {
        var sut = Resolve<IncludePostProcessor>();

        var configPath = Fs.CurrentDirectory().File("my-include.yml");

        Fs.AddFile(
            configPath,
            new MockFileData(
                """
                asdf: invalid
                """
            )
        );

        var config = new RootConfigYaml
        {
            Radarr = new Dictionary<string, RadarrConfigYaml?>
            {
                ["service1"] = new()
                {
                    Include = [new ConfigYamlInclude { Config = configPath.FullName }],
                },
            },
        };

        var act = () => sut.Process(config);

        act.Should()
            .Throw<YamlIncludeException>()
            .WithMessage("*parse include file*my-include.yml*");
    }

    [Test]
    public void Throw_when_unable_to_validate()
    {
        var sut = Resolve<IncludePostProcessor>();

        var configPath = Fs.CurrentDirectory().File("my-include.yml");

        Fs.AddFile(
            configPath,
            new MockFileData(
                """
                custom_format_groups:
                  add:
                    - select:
                        - some-cf
                """
            )
        );

        var config = new RootConfigYaml
        {
            Radarr = new Dictionary<string, RadarrConfigYaml?>
            {
                ["service1"] = new()
                {
                    Include = [new ConfigYamlInclude { Config = configPath.FullName }],
                },
            },
        };

        var act = () => sut.Process(config);

        act.Should()
            .Throw<YamlIncludeException>()
            .WithMessage("*Validation*failed*my-include.yml*");
    }

    [Test]
    public void Merge_works()
    {
        var sut = Resolve<IncludePostProcessor>();

        var configPath1 = Fs.CurrentDirectory().File("my-include1.yml");
        Fs.AddFile(
            configPath1,
            new MockFileData(
                """
                custom_formats:
                  - trash_ids:
                      - 496f355514737f7d83bf7aa4d24f8169

                quality_definition:
                  type: anime
                  preferred_ratio: 0.75

                delete_old_custom_formats: false
                """
            )
        );

        var configPath2 = Fs.CurrentDirectory().File("sub_dir/my-include2.yml");
        Fs.AddFile(
            configPath2,
            new MockFileData(
                """
                custom_formats:
                  - trash_ids:
                      - 240770601cc226190c367ef59aba7463

                delete_old_custom_formats: true
                """
            )
        );

        var config = new RootConfigYaml
        {
            Radarr = new Dictionary<string, RadarrConfigYaml?>
            {
                ["service1"] = new()
                {
                    BaseUrl = "the_base_url",
                    ApiKey = "the_api_key",
                    CustomFormats =
                    [
                        new CustomFormatConfigYaml
                        {
                            TrashIds = ["2f22d89048b01681dde8afe203bf2e95"],
                        },
                    ],
                    QualityDefinition = new QualitySizeConfigYaml { Type = "series" },
                    Include =
                    [
                        new ConfigYamlInclude { Config = configPath1.FullName },
                        new ConfigYamlInclude { Config = configPath2.FullName },
                    ],
                },
            },
        };

        var result = sut.Process(config);

        result
            .Should()
            .BeEquivalentTo(
                new RootConfigYaml
                {
                    Radarr = new Dictionary<string, RadarrConfigYaml?>
                    {
                        ["service1"] = new()
                        {
                            BaseUrl = "the_base_url",
                            ApiKey = "the_api_key",
                            Include = null,
                            CustomFormats =
                            [
                                new CustomFormatConfigYaml
                                {
                                    TrashIds =
                                    [
                                        "496f355514737f7d83bf7aa4d24f8169",
                                        "240770601cc226190c367ef59aba7463",
                                    ],
                                },
                                new CustomFormatConfigYaml
                                {
                                    TrashIds = ["2f22d89048b01681dde8afe203bf2e95"],
                                },
                            ],
                            QualityDefinition = new QualitySizeConfigYaml
                            {
                                Type = "series",
                                PreferredRatio = 0.75m,
                            },
                            DeleteOldCustomFormats = true,
                        },
                    },
                }
            );
    }

    [Test]
    public void Enabled_in_an_include_is_ignored_with_a_warning()
    {
        var sut = Resolve<IncludePostProcessor>();

        var includePath = Fs.CurrentDirectory().File("include.yml");
        Fs.AddFile(includePath, new MockFileData("enabled: false"));

        var config = new RootConfigYaml
        {
            Radarr = new Dictionary<string, RadarrConfigYaml?>
            {
                ["service1"] = new()
                {
                    BaseUrl = "http://localhost",
                    ApiKey = "key",
                    Include = [new ConfigYamlInclude { Config = includePath.FullName }],
                },
            },
        };

        var result = sut.Process(config);

        result.Radarr.Should().ContainKey("service1").WhoseValue!.Enabled.Should().BeNull();
        _log.Received().Warning("`enabled` is not allowed in YAML includes");
    }

    [Test]
    public void Merge_custom_format_groups_by_trash_id()
    {
        var sut = Resolve<IncludePostProcessor>();

        var includePath = Fs.CurrentDirectory().File("include.yml");
        Fs.AddFile(
            includePath,
            new MockFileData(
                """
                custom_format_groups:
                  add:
                    - trash_id: group-1
                      assign_scores_to:
                        - trash_id: profile-from-include
                      select:
                        - cf-selected-by-include
                    - trash_id: group-2
                      select:
                        - cf-only-in-include
                """
            )
        );

        var config = new RootConfigYaml
        {
            Radarr = new Dictionary<string, RadarrConfigYaml?>
            {
                ["service1"] = new()
                {
                    BaseUrl = "http://localhost",
                    ApiKey = "key",
                    CustomFormatGroups = new CustomFormatGroupsConfigYaml
                    {
                        Add =
                        [
                            new CustomFormatGroupConfigYaml
                            {
                                TrashId = "group-1",
                                AssignScoresTo =
                                [
                                    new CfGroupAssignScoresToConfigYaml
                                    {
                                        TrashId = "profile-from-config",
                                    },
                                ],
                                Select = ["cf-selected-by-config"],
                            },
                        ],
                    },
                    Include = [new ConfigYamlInclude { Config = includePath.FullName }],
                },
            },
        };

        var result = sut.Process(config);

        result
            .Radarr.Should()
            .ContainKey("service1")
            .WhoseValue!.CustomFormatGroups!.Add.Should()
            .BeEquivalentTo(
                new CustomFormatGroupConfigYaml[]
                {
                    new()
                    {
                        TrashId = "group-1",
                        AssignScoresTo =
                        [
                            new CfGroupAssignScoresToConfigYaml { TrashId = "profile-from-config" },
                        ],
                        Select = ["cf-selected-by-config"],
                    },
                    new() { TrashId = "group-2", Select = ["cf-only-in-include"] },
                }
            );
    }

    [Test]
    public void Merge_custom_format_group_select_all_and_exclude_override()
    {
        var result = MergeGroupWithInclude(
            "select: [cf1]",
            new CustomFormatGroupConfigYaml
            {
                TrashId = "group-1",
                SelectAll = true,
                Exclude = ["cf2"],
            }
        );

        result
            .Should()
            .BeEquivalentTo(
                new CustomFormatGroupConfigYaml
                {
                    TrashId = "group-1",
                    SelectAll = true,
                    Exclude = ["cf2"],
                }
            );
    }

    [Test]
    public void Merge_custom_format_group_select_replaces_included_select_all()
    {
        var result = MergeGroupWithInclude(
            "select_all: true",
            new CustomFormatGroupConfigYaml { TrashId = "group-1", Select = ["cf1"] }
        );

        result
            .Should()
            .BeEquivalentTo(
                new CustomFormatGroupConfigYaml { TrashId = "group-1", Select = ["cf1"] }
            );
    }

    [Test]
    public void Merge_custom_format_group_exclude_removes_included_select()
    {
        var result = MergeGroupWithInclude(
            "select: [cf1, cf2]",
            new CustomFormatGroupConfigYaml { TrashId = "group-1", Exclude = ["cf1"] }
        );

        result
            .Should()
            .BeEquivalentTo(
                new CustomFormatGroupConfigYaml
                {
                    TrashId = "group-1",
                    Select = ["cf2"],
                    Exclude = ["cf1"],
                }
            );
    }

    [Test]
    public void Merge_custom_format_group_select_removes_included_exclude()
    {
        var result = MergeGroupWithInclude(
            "exclude: [cf1, cf2]",
            new CustomFormatGroupConfigYaml { TrashId = "group-1", Select = ["cf1"] }
        );

        result
            .Should()
            .BeEquivalentTo(
                new CustomFormatGroupConfigYaml
                {
                    TrashId = "group-1",
                    Select = ["cf1"],
                    Exclude = ["cf2"],
                }
            );
    }

    private CustomFormatGroupConfigYaml MergeGroupWithInclude(
        string includedSetting,
        CustomFormatGroupConfigYaml configGroup
    )
    {
        var sut = Resolve<IncludePostProcessor>();

        var includePath = Fs.CurrentDirectory().File("include.yml");
        Fs.AddFile(
            includePath,
            new MockFileData(
                $"""
                custom_format_groups:
                  add:
                    - trash_id: group-1
                      {includedSetting}
                """
            )
        );

        var config = new RootConfigYaml
        {
            Radarr = new Dictionary<string, RadarrConfigYaml?>
            {
                ["service1"] = new()
                {
                    CustomFormatGroups = new CustomFormatGroupsConfigYaml { Add = [configGroup] },
                    Include = [new ConfigYamlInclude { Config = includePath.FullName }],
                },
            },
        };

        return sut.Process(config).Radarr!["service1"]!.CustomFormatGroups!.Add!.Single();
    }
}
