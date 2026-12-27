using System.IO.Abstractions;
using Recyclarr.Config.Models;
using Recyclarr.Server.Sync;
using Recyclarr.Server.Tests.Reusable;

namespace Recyclarr.Server.Tests.Sync;

internal sealed class ServerConfigLoaderTest : ServerIntegrationFixture
{
    // Instances sharing a base URL are rejected as split, so each gets its own host.
    private void AddConfig(IFileInfo file, string instanceName)
    {
        Fs.AddFile(
            file,
            new MockFileData(
                $"""
                radarr:
                  {instanceName}:
                    base_url: http://{instanceName}:7878
                    api_key: asdf
                """
            )
        );
    }

    [Test]
    public void Every_config_location_is_loaded()
    {
        AddConfig(Paths.ConfigDirectory.File("recyclarr.yml"), "from-main-file");
        AddConfig(Paths.YamlConfigDirectory.File("extra.yml"), "from-configs-directory");

        var load = Resolve<ServerConfigLoader>().LoadServerConfiguration();

        load.Candidates.Should()
            .OnlyContain(x => x.Configuration != null)
            .And.Subject.Select(x => x.Name)
            .Should()
            .BeEquivalentTo("from-main-file", "from-configs-directory");
    }

    [Test]
    public void Conflicting_main_config_files_fail_every_config_file()
    {
        AddConfig(Paths.ConfigDirectory.File("recyclarr.yml"), "yml");
        AddConfig(Paths.ConfigDirectory.File("recyclarr.yaml"), "yaml");

        var load = Resolve<ServerConfigLoader>().LoadServerConfiguration();

        load.Candidates.Should().BeEmpty();
        load.FileFailures.Should().ContainSingle().Which.File.Should().BeNull();
    }

    // The first include sets up each group, the second overrides one, and the instance the rest.
    // Conflicting options left in any merged group would fail validation and load nothing.
    [Test]
    public void Later_custom_format_group_options_win_over_included_ones()
    {
        Fs.AddFile(
            Paths.YamlIncludeDirectory.File("first.yml"),
            new MockFileData(
                """
                custom_format_groups:
                  add:
                    - trash_id: replaced
                      assign_scores_to: [{ trash_id: old-profile }]
                      select: [old-select]
                      exclude: [old-exclude]
                    - trash_id: kept-select
                      assign_scores_to: [{ trash_id: old-profile }]
                      select: [old-select]
                      exclude: [old-exclude]
                    - trash_id: kept-select-all
                      select_all: true
                    - trash_id: select-all-over-select
                      select: [old-select]
                    - trash_id: select-over-select-all
                      select_all: true
                    - trash_id: select-all-turned-off
                      select_all: true
                    - trash_id: exclude-over-select
                      select: [cf-1, cf-2]
                    - trash_id: select-over-exclude
                      exclude: [cf-1, cf-2]
                    - trash_id: second-include-over-first
                      select: [old-select]
                """
            )
        );
        Fs.AddFile(
            Paths.YamlIncludeDirectory.File("second.yml"),
            new MockFileData(
                """
                custom_format_groups:
                  add:
                    - trash_id: second-include-over-first
                      select_all: true
                      exclude: [new-exclude]
                """
            )
        );
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                """
                radarr:
                  movies:
                    base_url: http://movies:7878
                    api_key: asdf
                    include:
                      - config: first.yml
                      - config: second.yml
                    custom_format_groups:
                      add:
                        - trash_id: replaced
                          assign_scores_to: [{ trash_id: new-profile }]
                          select: [new-select]
                          exclude: [new-exclude]
                        - trash_id: kept-select
                        - trash_id: kept-select-all
                        - trash_id: select-all-over-select
                          select_all: true
                        - trash_id: select-over-select-all
                          select: [new-select]
                        - trash_id: select-all-turned-off
                          select_all: false
                        - trash_id: exclude-over-select
                          exclude: [CF-1]
                        - trash_id: select-over-exclude
                          select: [CF-1]
                        - trash_id: only-in-instance
                          select_all: true
                """
            )
        );

        var load = Resolve<ServerConfigLoader>().LoadServerConfiguration();

        var candidate = load.Candidates.Should().ContainSingle().Which;
        candidate.Errors.Should().BeEmpty();
        candidate
            .Configuration.Should()
            .BeOfType<RadarrConfiguration>()
            .Which.CustomFormatGroups.Add.Should()
            .BeEquivalentTo(
                new CustomFormatGroupConfig[]
                {
                    new()
                    {
                        TrashId = "replaced",
                        AssignScoresTo = [new AssignScoresToConfig { TrashId = "new-profile" }],
                        Select = ["new-select"],
                        Exclude = ["new-exclude"],
                    },
                    new()
                    {
                        TrashId = "kept-select",
                        AssignScoresTo = [new AssignScoresToConfig { TrashId = "old-profile" }],
                        Select = ["old-select"],
                        Exclude = ["old-exclude"],
                    },
                    new() { TrashId = "kept-select-all", SelectAll = true },
                    new() { TrashId = "select-all-over-select", SelectAll = true },
                    new() { TrashId = "select-over-select-all", Select = ["new-select"] },
                    new() { TrashId = "select-all-turned-off" },
                    new()
                    {
                        TrashId = "exclude-over-select",
                        Select = ["cf-2"],
                        Exclude = ["CF-1"],
                    },
                    new()
                    {
                        TrashId = "select-over-exclude",
                        Select = ["CF-1"],
                        Exclude = ["cf-2"],
                    },
                    new()
                    {
                        TrashId = "second-include-over-first",
                        SelectAll = true,
                        Exclude = ["new-exclude"],
                    },
                    new() { TrashId = "only-in-instance", SelectAll = true },
                }
            );
    }

    private T LoadInstance<T>(string include, string config)
        where T : ServiceConfiguration
    {
        Fs.AddFile(Paths.YamlIncludeDirectory.File("include.yml"), new MockFileData(include));
        Fs.AddFile(Paths.ConfigDirectory.File("recyclarr.yml"), new MockFileData(config));

        var load = Resolve<ServerConfigLoader>().LoadServerConfiguration();

        var candidate = load.Candidates.Should().ContainSingle().Which;
        candidate.Errors.Should().BeEmpty();
        return candidate.Configuration.Should().BeOfType<T>().Which;
    }

    [Test]
    public void Skipping_an_included_custom_format_group_removes_it()
    {
        var config = LoadInstance<RadarrConfiguration>(
            """
            custom_format_groups:
              skip: [skipped-by-include]
              add:
                - trash_id: added-then-skipped
                - trash_id: kept
            """,
            """
            radarr:
              movies:
                base_url: http://movies:7878
                api_key: asdf
                include:
                  - config: include.yml
                custom_format_groups:
                  skip: [ADDED-THEN-SKIPPED]
            """
        );

        config
            .CustomFormatGroups.Should()
            .BeEquivalentTo(
                new CustomFormatGroupsConfig
                {
                    Skip = ["skipped-by-include", "ADDED-THEN-SKIPPED"],
                    Add = [new CustomFormatGroupConfig { TrashId = "kept" }],
                }
            );
    }

    private const string SizeSection =
        "quality_definition:\n      type: movie\n      qualities:\n        - name: X\n          min: ";
    private const string PropersSection = "media_management:\n      propers_and_repacks: ";

    [Test]
    [Arguments(SizeSection + "big", false)]
    [Arguments(SizeSection + "unlimited", true)]
    [Arguments(PropersSection + "sometimes", false)]
    [Arguments(PropersSection + "do_not_prefer", true)]
    public void Value_fields_load_only_with_valid_values(string section, bool loads)
    {
        Fs.AddFile(
            Paths.ConfigDirectory.File("recyclarr.yml"),
            new MockFileData(
                $"""
                radarr:
                  movies:
                    base_url: http://movies:7878
                    api_key: asdf
                    {section}
                """
            )
        );

        var load = Resolve<ServerConfigLoader>().LoadServerConfiguration();

        var candidate = load.Candidates.Should().ContainSingle().Which;
        (candidate.Configuration is not null).Should().Be(loads);
        candidate.Errors.Should().HaveCount(loads ? 0 : 1);
    }
}
