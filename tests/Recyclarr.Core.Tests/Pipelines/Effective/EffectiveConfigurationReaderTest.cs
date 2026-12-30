using System.IO.Abstractions;
using System.Text.Json;
using Autofac;
using Recyclarr.Compatibility;
using Recyclarr.Config.Models;
using Recyclarr.Core.TestLibrary;
using Recyclarr.Json;
using Recyclarr.Pipelines.Effective;
using Recyclarr.Pipelines.Plan;
using Recyclarr.Pipelines.QualityProfile;
using Recyclarr.ResourceProviders.Domain;
using Recyclarr.TrashGuide.QualitySize;

namespace Recyclarr.Core.Tests.Pipelines.Effective;

/// <summary>
/// What the reader shows must be what a sync does, so these tests compare it with the plan built
/// from the same configuration.
/// </summary>
internal sealed class EffectiveConfigurationReaderTest : CoreIntegrationTestFixture
{
    private static readonly DetectedService SonarrV4 = new(
        new Version(4, 0),
        ServiceApiTarget.SonarrV3
    );

    private static readonly DetectedService SonarrV5 = new(
        new Version(5, 0),
        ServiceApiTarget.SonarrV5
    );

    [Before(Test)]
    public void AddGuideData()
    {
        AddSizes("series", new QualityItemValues(5, 30, 50));
        AddSizes("anime", new QualityItemValues(2, 10, 20));
        AddSizes("remux", new QualityItemValues(7, 35, 70));

        AddGuide(
            "profile",
            new SonarrQualityProfileResource
            {
                TrashId = "qp-sized",
                Name = "Guide Sized",
                TrashScoreSet = "strict",
                UpgradeAllowed = true,
                Cutoff = "HDTV-1080p",
                CutoffFormatScore = 1000,
                MinFormatScore = 10,
                MinUpgradeFormatScore = 5,
                Items = [new QualityProfileQualityItem { Name = "HDTV-1080p", Allowed = true }],
                TrashQualityDefinition = new Dictionary<string, string> { ["x"] = "qs-remux" },
            }
        );
        AddGuide(
            "profile-dangling",
            new SonarrQualityProfileResource
            {
                TrashId = "qp-dangling",
                Name = "Dangling",
                TrashQualityDefinition = new Dictionary<string, string> { ["x"] = "missing" },
            }
        );
    }

    private static SonarrConfiguration Config() =>
        NewConfig.Sonarr() with
        {
            QualityDefinition = new QualityDefinitionConfig { Type = "series" },
            QualityProfiles =
            [
                new QualityProfileConfig { TrashId = "qp-sized", MinFormatScore = 20 },
                new QualityProfileConfig
                {
                    TrashId = "qp-sized",
                    Name = "Own Sizes",
                    QualityDefinition = new QualityDefinitionConfig
                    {
                        Type = "anime",
                        Qualities =
                        [
                            new QualityDefinitionItemConfig
                            {
                                Name = "HDTV-1080p",
                                Min = new QualitySizeValue.Numeric(4),
                                Max = new QualitySizeValue.Unlimited(),
                            },
                        ],
                    },
                },
                new QualityProfileConfig { TrashId = "qp-dangling" },
                new QualityProfileConfig { Name = "User Defined" },
                new QualityProfileConfig { TrashId = "unknown" },
                new QualityProfileConfig { Name = "Twin" },
                new QualityProfileConfig { Name = "twin" },
            ],
        };

    [Test]
    public void Used_profiles_have_the_settings_that_syncs_plan()
    {
        var config = Config();

        var used = Read(config, SonarrV5).QualityProfiles.Where(x => x.SkipReason is null);
        var planned = Plan(config, SonarrV5).QualityProfiles;

        used.Select(x => new
            {
                x.Name,
                UpgradeAllowed = x.UpgradeAllowed.Value,
                UntilQuality = x.UpgradeUntilQuality.Value ?? "",
                UntilScore = x.UpgradeUntilScore.Value,
                MinScore = x.MinFormatScore.Value,
                MinUpgradeScore = x.MinUpgradeFormatScore.Value,
                ScoreSet = x.ScoreSet.Value,
                Qualities = x.Qualities.Value ?? [],
            })
            .Should()
            .BeEquivalentTo(
                planned.Select(x => new
                {
                    x.Name,
                    UpgradeAllowed = x.ManagedUpgradeAllowed,
                    UntilQuality = x.ManagedCutoffName ?? "",
                    UntilScore = x.ManagedCutoffFormatScore,
                    MinScore = x.ManagedMinFormatScore,
                    MinUpgradeScore = x.ManagedMinUpgradeFormatScore,
                    x.Config.ScoreSet,
                    x.Config.Qualities,
                })
            );
    }

    [Test]
    public void Configured_values_stand_beside_the_guides()
    {
        var profile = Read(Config(), SonarrV5).QualityProfiles[0];

        profile.Name.Should().Be("Guide Sized");
        profile.GuideProfile.Should().Be(new GuideProfileReference("qp-sized", "Guide Sized"));
        profile.MinFormatScore.Should().Be(new EffectiveSetting<int?>(20, 10));
        profile.UpgradeUntilScore.Should().Be(new EffectiveSetting<int?>(1000, 1000));
    }

    [Test]
    public void Settings_that_nothing_sets_have_no_value()
    {
        var profile = Read(Config(), SonarrV5).QualityProfiles[3];

        profile.Name.Should().Be("User Defined");
        profile.GuideProfile.Should().BeNull();
        profile.UpgradeAllowed.Should().Be(new EffectiveSetting<bool?>(null, null));
        profile.UpgradeUntilQuality.Value.Should().BeNull();
        profile.Qualities.Value.Should().BeNull();
    }

    [Test]
    public void Skipped_profiles_stay_with_their_reason()
    {
        var config = Config();

        var skipped = Read(config, SonarrV5).QualityProfiles.Where(x => x.SkipReason is not null);

        skipped
            .Select(x => (x.Name, x.SkipReason))
            .Should()
            .Equal(
                ("unknown", ConfigurationSkipReason.QualityProfileNotInGuide),
                ("Twin", ConfigurationSkipReason.QualityProfileDuplicateName),
                ("twin", ConfigurationSkipReason.QualityProfileDuplicateName)
            );
        Plan(config, SonarrV5)
            .Outcomes.Should()
            .Contain([
                new InvalidQualityProfileTrashIdOutcome("unknown"),
                new DuplicateQualityProfileNameOutcome("Twin"),
            ]);
    }

    [Test]
    public void Profiles_have_the_sizes_that_syncs_plan_for_them()
    {
        var config = Config();

        var used = Read(config, SonarrV5).QualityProfiles.Where(x => x.SkipReason is null);
        var values = Resolve<EffectiveConfigurationReader>()
            .ReadQualitySizes(config)
            .ToDictionary(x => x.Id);
        var planned = Plan(config, SonarrV5).QualityProfiles;

        used.Select(x => (Profile: x.Name, Sizes: x.QualitySizes as KnownProfileSizes))
            .Select(x => new
            {
                x.Profile,
                x.Sizes?.Source,
                Type = x.Sizes?.Sizes?.Name,
                Sizes = x.Sizes?.Sizes is { } sizes
                    ? values[sizes.Id]
                        .Qualities.Select(q => new PlannedQualityItem(
                            q.Quality,
                            q.Min.Value ?? 0,
                            q.Max.Value,
                            q.Preferred.Value
                        ))
                    : null,
            })
            .Should()
            .BeEquivalentTo(
                planned.Select(x => new
                {
                    Profile = x.Name,
                    Source = x.QualitySizesSource,
                    x.QualitySizes?.Type,
                    Sizes = x.QualitySizes?.Qualities,
                })
            );
    }

    [Test]
    public void Sizes_a_profile_asks_for_are_marked_where_the_version_ignores_them()
    {
        var profiles = Read(Config(), SonarrV4).QualityProfiles;
        var instanceSizes = new QualitySizesReference("qs-series", "series");

        profiles[0]
            .QualitySizes.Should()
            .Be(new KnownProfileSizes(instanceSizes, QualitySizeSource.Instance, null));
        profiles[1]
            .QualitySizes.Should()
            .Be(
                new KnownProfileSizes(
                    instanceSizes,
                    QualitySizeSource.Instance,
                    ConfigurationSkipReason.ProfileSizesNotSupported
                )
            );
    }

    [Test]
    public void Broken_guide_reference_leaves_a_profile_without_sizes()
    {
        var profile = Read(Config(), SonarrV5).QualityProfiles[2];

        profile
            .QualitySizes.Should()
            .Be(new KnownProfileSizes(null, null, ConfigurationSkipReason.ProfileSizesNotInGuide));
    }

    [Test]
    public void Sizes_are_unknown_only_where_the_missing_version_decides_them()
    {
        var profiles = Read(Config(), service: null).QualityProfiles;

        profiles[0].QualitySizes.Should().Be(new UnknownProfileSizes());
        profiles[3]
            .QualitySizes.Should()
            .Be(
                new KnownProfileSizes(
                    new QualitySizesReference("qs-series", "series"),
                    QualitySizeSource.Instance,
                    null
                )
            );
    }

    [Test]
    public void Changed_sizes_keep_the_guides_name_and_values_under_their_own_id()
    {
        var config = Config() with
        {
            QualityDefinition = new QualityDefinitionConfig { Type = "anime" },
        };

        var anime = Resolve<EffectiveConfigurationReader>()
            .ReadQualitySizes(config)
            .Where(x => x.Name == "anime")
            .ToList();

        anime.Should().HaveCount(2);
        anime[0].Id.Should().Be("qs-anime");
        var changed = anime[1].Qualities.Should().ContainSingle().Subject;
        changed.Min.Should().Be(new EffectiveSetting<decimal?>(4, 2));
        changed.Preferred.Should().Be(new EffectiveSetting<decimal?>(10, 10));
        changed.Max.Should().Be(new EffectiveSetting<decimal?>(null, 20));
    }

    [Test]
    public void Sizes_that_syncs_cannot_use_have_a_reason()
    {
        var config = NewConfig.Sonarr() with
        {
            QualityDefinition = new QualityDefinitionConfig { Type = "nope" },
            QualityProfiles =
            [
                new QualityProfileConfig
                {
                    Name = "Upside Down",
                    QualityDefinition = new QualityDefinitionConfig
                    {
                        Type = "series",
                        Qualities =
                        [
                            new QualityDefinitionItemConfig
                            {
                                Name = "HDTV-1080p",
                                Min = new QualitySizeValue.Numeric(40),
                            },
                        ],
                    },
                },
            ],
        };

        var sizes = Resolve<EffectiveConfigurationReader>().ReadQualitySizes(config);

        sizes[0].SkipReason.Should().Be(ConfigurationSkipReason.QualitySizesNotInGuide);
        sizes[0].Qualities.Should().BeEmpty();
        sizes[1].SkipReason.Should().BeNull();
        sizes[1]
            .Qualities.Should()
            .ContainSingle()
            .Which.SkipReason.Should()
            .Be(ConfigurationSkipReason.MinimumGreaterThanPreferred);
    }

    private SonarrConfiguration ConfigWithCustomFormats()
    {
        foreach (var (id, name, scores) in GuideFormats)
        {
            AddGuide(
                id,
                new SonarrCustomFormatResource
                {
                    TrashId = id,
                    Name = name,
                    TrashScores = scores,
                }
            );
        }

        AddGuide(
            "profile-formats",
            new SonarrQualityProfileResource
            {
                TrashId = "qp-formats",
                Name = "Guide Formats",
                TrashScoreSet = "strict",
                FormatItems = new Dictionary<string, string> { ["Shared"] = "cf-shared" },
            }
        );
        AddGuide(
            "group-default",
            Group("group-default", "Default Group", isDefault: true),
            GlobalJsonSerializerSettings.Metadata
        );
        AddGuide(
            "group-added",
            Group("group-added", "Added Group", isDefault: false),
            GlobalJsonSerializerSettings.Metadata
        );

        return NewConfig.Sonarr() with
        {
            DeleteOldCustomFormats = true,
            QualityProfiles =
            [
                new QualityProfileConfig { TrashId = "qp-formats" },
                new QualityProfileConfig { Name = "User Defined" },
            ],
            CustomFormats =
            [
                new CustomFormatConfig
                {
                    TrashIds = ["cf-shared", "cf-unknown"],
                    AssignScoresTo =
                    [
                        new AssignScoresToConfig { Name = "guide formats", Score = 77 },
                        new AssignScoresToConfig { Name = "Only Scored" },
                    ],
                },
                new CustomFormatConfig { TrashIds = ["cf-twin-1", "cf-twin-2", "cf-unscored"] },
            ],
            CustomFormatGroups = new CustomFormatGroupsConfig
            {
                Add =
                [
                    new CustomFormatGroupConfig
                    {
                        TrashId = "group-added",
                        Select = ["cf-optional"],
                        Exclude = ["cf-default"],
                        AssignScoresTo = [new AssignScoresToConfig { Name = "User Defined" }],
                    },
                ],
            },
        };
    }

    private static readonly IReadOnlyList<(
        string Id,
        string Name,
        Dictionary<string, int> Scores
    )> GuideFormats =
    [
        ("cf-shared", "Shared", new() { ["default"] = 10, ["strict"] = 20 }),
        ("cf-required", "Required", new() { ["default"] = 30 }),
        ("cf-default", "On By Default", new() { ["default"] = 40 }),
        ("cf-optional", "Optional", new() { ["default"] = 50 }),
        ("cf-twin-1", "Twin Format", []),
        ("cf-twin-2", "twin format", []),
        ("cf-unscored", "Unscored", []),
    ];

    private static SonarrCfGroupResource Group(string id, string name, bool isDefault) =>
        new()
        {
            TrashId = id,
            Name = name,
            Default = isDefault ? "true" : "",
            CustomFormats =
            [
                new CfGroupCustomFormat
                {
                    TrashId = "cf-required",
                    Name = "Required",
                    Required = true,
                },
                new CfGroupCustomFormat
                {
                    TrashId = "cf-default",
                    Name = "On By Default",
                    Default = true,
                },
                new CfGroupCustomFormat { TrashId = "cf-optional", Name = "Optional" },
            ],
            QualityProfiles = new CfGroupProfiles
            {
                Include = new Dictionary<string, string> { ["x"] = "qp-formats" },
            },
        };

    [Test]
    public void Used_custom_formats_have_the_scores_that_syncs_plan()
    {
        var config = ConfigWithCustomFormats();

        var used = Read(config, SonarrV4).CustomFormats.Where(x => x.SkipReason is null).ToList();
        var plan = Plan(config, SonarrV4);

        used.Select(x => x.TrashId)
            .Should()
            .BeEquivalentTo(plan.CustomFormats.Select(x => x.Resource.TrashId));
        ScoresShown(config).Should().BeEquivalentTo(ScoresPlanned(config));
    }

    [Test]
    public void Profiles_that_share_a_name_get_the_scores_that_syncs_plan()
    {
        var config = ConfigWithCustomFormats() with
        {
            QualityProfiles =
            [
                new QualityProfileConfig { TrashId = "qp-formats" },
                new QualityProfileConfig { Name = "Guide Formats" },
            ],
            CustomFormats =
            [
                new CustomFormatConfig
                {
                    TrashIds = ["cf-shared"],
                    AssignScoresTo = [new AssignScoresToConfig { Name = "Guide Formats" }],
                },
            ],
            CustomFormatGroups = new CustomFormatGroupsConfig(),
        };

        ScoresShown(config).Should().BeEquivalentTo(ScoresPlanned(config));
    }

    [Test]
    public void Profile_named_in_different_letter_case_is_one_profile()
    {
        var config = ConfigWithCustomFormats() with
        {
            CustomFormats =
            [
                new CustomFormatConfig
                {
                    TrashIds = ["cf-shared"],
                    AssignScoresTo = [new AssignScoresToConfig { Name = "Only Scored" }],
                },
                new CustomFormatConfig
                {
                    TrashIds = ["cf-default"],
                    AssignScoresTo = [new AssignScoresToConfig { Name = "only scored" }],
                },
            ],
        };

        ScoresShown(config).Should().BeEquivalentTo(ScoresPlanned(config));
        Read(config, SonarrV4)
            .QualityProfiles.Select(x => x.Name)
            .Should()
            .Equal("Guide Formats", "User Defined", "Only Scored");
    }

    private IEnumerable<(string Profile, string TrashId, int? Score)> ScoresShown(
        SonarrConfiguration config
    ) =>
        Read(config, SonarrV4)
            .CustomFormats.Where(x => x.SkipReason is null)
            .SelectMany(x => x.UsedBy.Select(y => (y.Profile, x.TrashId, y.Score)));

    private IEnumerable<(string Profile, string TrashId, int? Score)> ScoresPlanned(
        SonarrConfiguration config
    ) =>
        Plan(config, SonarrV4)
            .QualityProfiles.SelectMany(x =>
                x.CfScores.Select(y => (x.Name, y.TrashId, (int?)y.Score))
            );

    [Test]
    public void Custom_format_keeps_every_way_it_gets_into_a_profile()
    {
        var shared = Read(ConfigWithCustomFormats(), SonarrV4)
            .CustomFormats.Single(x => x.TrashId == "cf-shared");

        shared
            .UsedBy.Should()
            .BeEquivalentTo([
                new CustomFormatUse(
                    "Guide Formats",
                    Score: 77,
                    GuideScore: 20,
                    [new IndividualSource(), new GuideProfileSource()]
                ),
                new CustomFormatUse(
                    "Only Scored",
                    Score: 10,
                    GuideScore: 10,
                    [new IndividualSource()]
                ),
            ]);
    }

    [Test]
    public void Skipped_custom_formats_stay_with_their_reason()
    {
        var config = ConfigWithCustomFormats();

        var formats = Read(config, SonarrV4).CustomFormats;

        formats
            .Where(x => x.SkipReason is not null)
            .Select(x => (x.TrashId, x.Name, x.SkipReason))
            .Should()
            .Equal(
                ("cf-unknown", null, ConfigurationSkipReason.CustomFormatNotInGuide),
                ("cf-twin-1", "Twin Format", ConfigurationSkipReason.CustomFormatDuplicateName),
                ("cf-twin-2", "twin format", ConfigurationSkipReason.CustomFormatDuplicateName)
            );
        formats.Single(x => x.TrashId == "cf-unscored").UsedBy.Should().BeEmpty();
        Plan(config, SonarrV4)
            .Outcomes.Should()
            .Contain(new InvalidCustomFormatTrashIdOutcome("cf-unknown"));
    }

    [Test]
    public void Groups_show_which_members_each_profile_gets()
    {
        var profiles = Read(ConfigWithCustomFormats(), SonarrV4).QualityProfiles;

        GroupsOf("Guide Formats").Should().Equal(("Default Group", "cf-required,cf-default"));
        GroupsOf("User Defined").Should().Equal(("Added Group", "cf-required,cf-optional"));

        IEnumerable<(string, string)> GroupsOf(string profile) =>
            profiles
                .Single(x => x.Name == profile)
                .Groups.Select(x =>
                    (
                        x.Name,
                        string.Join(',', x.Members.Where(y => y.Included).Select(y => y.TrashId))
                    )
                );
    }

    [Test]
    public void Profile_that_only_gets_scores_is_listed_without_settings()
    {
        var config = ConfigWithCustomFormats() with
        {
            QualityDefinition = new QualityDefinitionConfig { Type = "series" },
        };

        var profile = Read(config, SonarrV5).QualityProfiles[^1];

        profile.Name.Should().Be("Only Scored");
        profile.UpgradeAllowed.Value.Should().BeNull();
        profile.QualitySizes.Should().BeNull();
    }

    [Test]
    public void Naming_lists_every_setting_with_the_pattern_that_syncs_plan()
    {
        AddGuide(
            "naming",
            new SonarrMediaNamingResource
            {
                Series = new Dictionary<string, string> { ["default"] = "series" },
                Episodes = new SonarrEpisodeNamingResource
                {
                    Standard = new Dictionary<string, string>
                    {
                        ["default"] = "standard",
                        ["default:4"] = "standard-v4",
                    },
                },
            }
        );
        var config = NewConfig.Sonarr() with
        {
            MediaManagement = new MediaManagementConfig
            {
                PropersAndRepacks = PropersAndRepacksMode.DoNotPrefer,
            },
            MediaNaming = new SonarrMediaNamingConfig
            {
                Series = "typo",
                Episodes = new SonarrEpisodeNamingConfig { Rename = true, Standard = "default" },
            },
        };

        var result = Read(config, service: null);
        var planned = Plan(config, SonarrV4)
            .MediaNaming.Should()
            .BeOfType<PlannedSonarrMediaNaming>()
            .Subject.Data;

        result.PropersAndRepacks.Should().Be(PropersAndRepacksMode.DoNotPrefer);
        result
            .Naming.Should()
            .Equal(
                new EffectiveNamingToggle
                {
                    Setting = "RenameEpisodes",
                    Value = planned.RenameEpisodes,
                },
                new EffectiveNamingFormat
                {
                    Setting = "StandardEpisodeFormat",
                    Name = "default",
                    Pattern = planned.StandardEpisodeFormat,
                },
                new EffectiveNamingFormat { Setting = "DailyEpisodeFormat" },
                new EffectiveNamingFormat { Setting = "AnimeEpisodeFormat" },
                new EffectiveNamingFormat
                {
                    Setting = "SeriesFolderFormat",
                    Name = "typo",
                    SkipReason = ConfigurationSkipReason.NamingFormatNotInGuide,
                },
                new EffectiveNamingFormat { Setting = "SeasonFolderFormat" }
            );
    }

    private EffectiveConfiguration Read(IServiceConfiguration config, DetectedService? service) =>
        Resolve<EffectiveConfigurationReader>().Read(config, service);

    private PipelinePlan Plan(IServiceConfiguration config, DetectedService service)
    {
        using var scope = ResolveWithConfig<PlanBuilder>(config, c => c.RegisterInstance(service));
        return scope.Entry.Build();
    }

    private sealed record QualityItemValues(decimal Min, decimal Preferred, decimal Max);

    private void AddSizes(string type, QualityItemValues values) =>
        AddGuide(
            $"sizes-{type}",
            new SonarrQualitySizeResource
            {
                TrashId = $"qs-{type}",
                Type = type,
                Qualities =
                [
                    new QualityItem
                    {
                        Quality = "HDTV-1080p",
                        Min = values.Min,
                        Preferred = values.Preferred,
                        Max = values.Max,
                    },
                ],
            }
        );

    private void AddGuide<TResource>(
        string name,
        TResource resource,
        JsonSerializerOptions? options = null
    )
        where TResource : class
    {
        var file = Fs.CurrentDirectory().SubDirectory("guide").File($"{name}.json");
        Fs.AddJsonFile(file, resource, options ?? GlobalJsonSerializerSettings.Guide);
        Guide.Files.Register<TResource>([file]);
    }
}
