using System.Text.Json;
using Recyclarr.Config.Models;
using Recyclarr.Core.TestLibrary;
using Recyclarr.Json;
using Recyclarr.Pipelines.Plan;
using Recyclarr.ResourceProviders.Domain;

namespace Recyclarr.Core.Tests.Pipelines.Plan;

internal sealed class PlanBuilderQualityProfileTest : PlanBuilderTestBase
{
    private GuideResourceTestData GuideData => new(Fs, Guide.Files);

    private void SetupCustomFormatGuideData(params (string Name, string TrashId)[] formats) =>
        GuideData.AddCustomFormats(formats);

    private void SetupQualityProfileGuideData(
        string trashId,
        string name,
        params (string Name, bool Allowed, string[]? Items)[] qualities
    ) => GuideData.AddQualityProfile(trashId, name, qualities);

    private void SetupQualityProfileWithFormatItems(
        string trashId,
        string name,
        string trashScoreSet,
        IReadOnlyDictionary<string, string> formatItems
    ) => GuideData.AddQualityProfileWithFormatItems(trashId, name, trashScoreSet, formatItems);

    private void SetupCustomFormatWithScores(
        string name,
        string trashId,
        params (string ScoreSet, int Score)[] scores
    ) => GuideData.AddCustomFormatWithScores(name, trashId, scores);

    [Test]
    public void Cf_id_hydration_visible_to_qp_scores()
    {
        var cf = new PlannedCustomFormat(NewCf.Data("Test", "cf1"));

        var qp = new PlannedQualityProfile.UserDefined
        {
            Name = "Test Profile",
            Config = new QualityProfileConfig { Name = "Test Profile" },
            IsManaged = false,
            CfScores = [new PlannedCfScore(cf, Score: 100)],
        };
        var plan = new PlannedQualityProfiles([qp]);

        // Simulate persistence setting the ID
        cf.Resource.Id = 42;

        // QP score sees hydrated ID via reference (ServiceId must track Resource.Id)
        plan.Items.First().CfScores.First().ServiceId.Should().Be(42);
    }

    [Test]
    public void Build_with_valid_quality_profile_trash_id_produces_plan()
    {
        SetupQualityProfileGuideData(
            "qp-trash-id",
            "Guide QP Name",
            ("HDTV-1080p", true, null),
            ("WEB 1080p", true, ["WEBDL-1080p", "WEBRip-1080p"])
        );

        var config = NewConfig.Radarr() with
        {
            QualityProfiles = [new QualityProfileConfig { TrashId = "qp-trash-id" }],
        };

        var sut = CreatePlanBuilder(config);

        var plan = sut.Build();

        plan.QualityProfiles.Should().ContainSingle();
        plan.QualityProfiles.First().Name.Should().Be("Guide QP Name");
        plan.QualityProfiles.First().GuideResource.Should().NotBeNull();
        plan.QualityProfiles.First().GuideResource!.TrashId.Should().Be("qp-trash-id");
    }

    [Test]
    public void Sonarr_profile_language_is_reported_as_ignored()
    {
        var config = NewConfig.Sonarr() with
        {
            QualityProfiles =
            [
                new QualityProfileConfig { Name = "WithLanguage", Language = "Any" },
                new QualityProfileConfig { Name = "WithoutLanguage" },
            ],
        };

        var plan = CreatePlanBuilder(config).Build();

        plan.Outcomes.Should()
            .ContainSingle()
            .Which.Should()
            .BeOfType<ProfileLanguageIgnoredOutcome>()
            .Which.Profile.Name.Should()
            .Be("WithLanguage");
    }

    [Test]
    public void Radarr_profile_language_is_not_reported_as_ignored()
    {
        var config = NewConfig.Radarr() with
        {
            QualityProfiles = [new QualityProfileConfig { Name = "Mine", Language = "Any" }],
        };

        var plan = CreatePlanBuilder(config).Build();

        plan.Outcomes.Should().BeEmpty();
    }

    [Test]
    public void Build_with_invalid_quality_profile_trash_id_reports_warning()
    {
        var config = NewConfig.Radarr() with
        {
            QualityProfiles = [new QualityProfileConfig { TrashId = "nonexistent-qp" }],
        };

        var sut = CreatePlanBuilder(config);

        var plan = sut.Build();

        plan.QualityProfiles.Should().BeEmpty();
        plan.Outcomes.Should()
            .ContainSingle()
            .Which.Should()
            .Be(new InvalidQualityProfileTrashIdOutcome("nonexistent-qp"));
    }

    [Test]
    public void Build_with_quality_profile_consolidates_qualities_from_guide()
    {
        SetupQualityProfileGuideData(
            "qp-with-qualities",
            "Profile With Qualities",
            ("Bluray-1080p", true, null),
            ("WEB 1080p", false, ["WEBDL-1080p", "WEBRip-1080p"])
        );

        // Config has no qualities - should consolidate from guide
        var config = NewConfig.Radarr() with
        {
            QualityProfiles = [new QualityProfileConfig { TrashId = "qp-with-qualities" }],
        };

        var sut = CreatePlanBuilder(config);

        var plan = sut.Build();

        var profile = plan.QualityProfiles.Single();
        profile.Config.Qualities.Should().HaveCount(2);
        profile
            .Config.Qualities.Select(q => q.Name)
            .Should()
            .BeEquivalentTo("Bluray-1080p", "WEB 1080p");
    }

    [Test]
    public void Build_with_score_set_uses_score_from_set()
    {
        SetupCustomFormatGuideData(("Test CF", "cf-with-scores"));

        // Need to setup the CF with score sets - let me use a more direct approach
        var registry = Guide.Files;
        var cf = new RadarrCustomFormatResource
        {
            Name = "CF With Score Set",
            TrashId = "cf-score-set",
            TrashScores = new Dictionary<string, int> { ["anime-radarr"] = 150, ["default"] = 50 },
        };
        var json = JsonSerializer.Serialize(cf, GlobalJsonSerializerSettings.Guide);
        var path = "/guide/radarr/cf/cf-score-set.json";
        Fs.AddFile(path, new MockFileData(json));
        registry.Register<RadarrCustomFormatResource>([Fs.FileInfo.New(path)]);

        var config = NewConfig.Radarr() with
        {
            CustomFormats =
            [
                new CustomFormatConfig
                {
                    TrashIds = ["cf-score-set"],
                    AssignScoresTo = [new AssignScoresToConfig { Name = "Test Profile" }],
                },
            ],
            QualityProfiles =
            [
                new QualityProfileConfig { Name = "Test Profile", ScoreSet = "anime-radarr" },
            ],
        };

        var sut = CreatePlanBuilder(config);

        var plan = sut.Build();

        var profile = plan.QualityProfiles.Single();
        profile.CfScores.Should().ContainSingle().Which.Score.Should().Be(150); // Score from anime-radarr set, not default 50
    }

    [Test]
    public void Build_with_assign_scores_to_trash_id_resolves_to_explicit_profile()
    {
        SetupCustomFormatGuideData(("Uncensored", "cf-uncensored"));

        // Guide QP has name "[Anime] Remux-1080p", but config overrides to "Remux-1080p - Anime"
        SetupQualityProfileGuideData(
            "qp-anime",
            "[Anime] Remux-1080p",
            ("Bluray-1080p", true, null)
        );

        var config = NewConfig.Radarr() with
        {
            CustomFormats =
            [
                new CustomFormatConfig
                {
                    TrashIds = ["cf-uncensored"],
                    AssignScoresTo =
                    [
                        // Uses trash_id instead of name to reference the QP
                        new AssignScoresToConfig { TrashId = "qp-anime", Score = 101 },
                    ],
                },
            ],
            QualityProfiles =
            [
                new QualityProfileConfig { TrashId = "qp-anime", Name = "Remux-1080p - Anime" },
            ],
        };

        var sut = CreatePlanBuilder(config);

        var plan = sut.Build();

        // The CF score should land on the explicit profile, not create a separate implicit one
        plan.QualityProfiles.Should()
            .ContainSingle()
            .Which.Name.Should()
            .Be("Remux-1080p - Anime");
        plan.QualityProfiles.Single()
            .CfScores.Should()
            .ContainSingle()
            .Which.Score.Should()
            .Be(101);
    }

    [Test]
    public void Build_with_duplicate_cf_in_profile_uses_first_score()
    {
        SetupCustomFormatGuideData(("Duplicate CF", "dup-cf"));

        var config = NewConfig.Radarr() with
        {
            CustomFormats =
            [
                new CustomFormatConfig
                {
                    TrashIds = ["dup-cf"],
                    AssignScoresTo =
                    [
                        new AssignScoresToConfig { Name = "Test Profile", Score = 100 },
                        new AssignScoresToConfig { Name = "Test Profile", Score = 200 },
                    ],
                },
            ],
            QualityProfiles = [new QualityProfileConfig { Name = "Test Profile" }],
        };

        var sut = CreatePlanBuilder(config);

        var plan = sut.Build();

        plan.QualityProfiles.Should()
            .ContainSingle()
            .Which.CfScores.Should()
            .ContainSingle()
            .Which.Score.Should()
            .Be(100);
    }

    [Test]
    public void Build_with_qp_formatItems_synthesizes_cfs()
    {
        // Setup CFs with default scores that will be referenced by QP formatItems
        SetupCustomFormatWithScores("CF One", "cf1", ("default", 100));
        SetupCustomFormatWithScores("CF Two", "cf2", ("default", 200));

        // Setup QP with formatItems referencing those CFs
        SetupQualityProfileWithFormatItems(
            "qp-with-format-items",
            "Guide Profile",
            "default",
            new Dictionary<string, string> { ["CF One"] = "cf1", ["CF Two"] = "cf2" }
        );

        // Config only specifies QP, not CFs - CFs should come from formatItems
        var config = NewConfig.Radarr() with
        {
            QualityProfiles = [new QualityProfileConfig { TrashId = "qp-with-format-items" }],
        };

        var sut = CreatePlanBuilder(config);

        var plan = sut.Build();

        // CFs should be synthesized from QP formatItems
        plan.CustomFormats.Should().HaveCount(2);
        plan.CustomFormats.Select(x => x.Resource.TrashId).Should().BeEquivalentTo("cf1", "cf2");

        // CFs should be assigned to the QP with scores from default score set
        var profile = plan.QualityProfiles.Single();
        profile.CfScores.Should().HaveCount(2);
        profile.CfScores.Select(x => x.Score).Should().BeEquivalentTo([100, 200]);
    }

    [Test]
    public void Build_with_qp_formatItems_inherits_trash_score_set()
    {
        // Setup CF with score sets
        var registry = Guide.Files;
        var cf = new RadarrCustomFormatResource
        {
            Name = "CF With Scores",
            TrashId = "cf-scores",
            TrashScores = new Dictionary<string, int> { ["anime-radarr"] = 200, ["default"] = 50 },
        };
        var json = JsonSerializer.Serialize(cf, GlobalJsonSerializerSettings.Guide);
        var path = "/guide/radarr/cf/cf-scores.json";
        Fs.AddFile(path, new MockFileData(json));
        registry.Register<RadarrCustomFormatResource>([Fs.FileInfo.New(path)]);

        // Setup QP with formatItems and trash_score_set
        SetupQualityProfileWithFormatItems(
            "qp-anime",
            "Anime Profile",
            "anime-radarr",
            new Dictionary<string, string> { ["CF With Scores"] = "cf-scores" }
        );

        // Config specifies QP without explicit score_set - should inherit from resource
        var config = NewConfig.Radarr() with
        {
            QualityProfiles = [new QualityProfileConfig { TrashId = "qp-anime" }],
        };

        var sut = CreatePlanBuilder(config);

        var plan = sut.Build();

        // Score should come from anime-radarr set (200), not default (50)
        var profile = plan.QualityProfiles.Single();
        profile.CfScores.Should().ContainSingle().Which.Score.Should().Be(200);
    }

    [Test]
    public void Build_with_qp_formatItems_merges_with_config_cfs()
    {
        // Setup CFs with scores
        SetupCustomFormatWithScores("CF One", "cf1", ("default", 100));
        SetupCustomFormatWithScores("CF Two", "cf2", ("default", 200));
        SetupCustomFormatWithScores("CF Three", "cf3", ("default", 300));

        // Setup QP with formatItems for cf1 and cf2
        SetupQualityProfileWithFormatItems(
            "qp-partial",
            "Guide Profile",
            "default",
            new Dictionary<string, string> { ["CF One"] = "cf1", ["CF Two"] = "cf2" }
        );

        // Config specifies cf2 (overlap) and cf3 (additional) with explicit scores
        var config = NewConfig.Radarr() with
        {
            CustomFormats =
            [
                new CustomFormatConfig
                {
                    TrashIds = ["cf2", "cf3"],
                    AssignScoresTo =
                    [
                        new AssignScoresToConfig { Name = "Guide Profile", Score = 999 },
                    ],
                },
            ],
            QualityProfiles = [new QualityProfileConfig { TrashId = "qp-partial" }],
        };

        var sut = CreatePlanBuilder(config);

        var plan = sut.Build();

        // All 3 CFs should be in plan (cf1 from formatItems, cf2 merged, cf3 from config)
        plan.CustomFormats.Should().HaveCount(3);
        plan.CustomFormats.Select(x => x.Resource.TrashId)
            .Should()
            .BeEquivalentTo("cf1", "cf2", "cf3");

        // cf2 is selected for the profile by both config and formatItems; the profile appears
        // once and the config score wins
        plan.CustomFormats.Should()
            .ContainSingle(x => x.Resource.TrashId == "cf2")
            .Which.AssignScoresTo.Should()
            .ContainSingle()
            .Which.Name.Should()
            .Be("Guide Profile");
        plan.QualityProfiles.Single()
            .CfScores.Should()
            .ContainSingle(x => x.TrashId == "cf2")
            .Which.Score.Should()
            .Be(999);
    }

    [Test]
    public void Config_score_from_cf_group_overrides_guide_score_from_format_items()
    {
        SetupCustomFormatWithScores("CF One", "cf1", ("default", 100));
        SetupQualityProfileWithFormatItems(
            "qp-guide",
            "Guide Profile",
            "default",
            new Dictionary<string, string> { ["CF One"] = "cf1" }
        );
        GuideData.AddCfGroup(
            "group",
            "Group",
            [
                new CfGroupCustomFormat
                {
                    TrashId = "cf1",
                    Name = "CF One",
                    Default = true,
                },
            ],
            new Dictionary<string, string> { ["Guide Profile"] = "qp-guide" }
        );

        // cf1 reaches the profile three ways: flat config without a score, the guide's format
        // items, and an explicit group with a score. The explicit score wins regardless of the
        // order the sources are read in.
        var config = NewConfig.Radarr() with
        {
            CustomFormats =
            [
                new CustomFormatConfig
                {
                    TrashIds = ["cf1"],
                    AssignScoresTo = [new AssignScoresToConfig { Name = "Guide Profile" }],
                },
            ],
            CustomFormatGroups = new CustomFormatGroupsConfig
            {
                Add =
                [
                    new CustomFormatGroupConfig
                    {
                        TrashId = "group",
                        AssignScoresTo =
                        [
                            new AssignScoresToConfig { Name = "Guide Profile", Score = 555 },
                        ],
                    },
                ],
            },
            QualityProfiles = [new QualityProfileConfig { TrashId = "qp-guide" }],
        };

        var plan = CreatePlanBuilder(config).Build();

        plan.CustomFormats.Should()
            .ContainSingle()
            .Which.AssignScoresTo.Should()
            .ContainSingle()
            .Which.Name.Should()
            .Be("Guide Profile");
        plan.QualityProfiles.Single()
            .CfScores.Should()
            .ContainSingle()
            .Which.Score.Should()
            .Be(555);
    }

    [Test]
    public void Duplicate_profile_names_reports_one_error_and_skips_all()
    {
        SetupQualityProfileGuideData("qp-trash-1", "Guide QP One", ("HDTV-1080p", true, null));
        SetupQualityProfileGuideData("qp-trash-2", "Guide QP Two", ("Bluray-1080p", true, null));

        // An odd count matters: none may survive because the entries before it cancelled out
        var config = NewConfig.Radarr() with
        {
            QualityProfiles =
            [
                new QualityProfileConfig { TrashId = "qp-trash-1", Name = "Same Name" },
                new QualityProfileConfig { TrashId = "qp-trash-2", Name = "Same Name" },
                new QualityProfileConfig { Name = "Same Name" },
            ],
        };

        var sut = CreatePlanBuilder(config);

        var plan = sut.Build();

        plan.QualityProfiles.Should().BeEmpty();
        plan.HasErrors.Should().BeTrue();
        plan.Outcomes.Should()
            .ContainSingle()
            .Which.Should()
            .Be(new DuplicateQualityProfileNameOutcome("Same Name"));
    }

    [Test]
    public void Same_trash_id_different_names_both_in_plan()
    {
        SetupQualityProfileGuideData("qp-shared", "Guide Default Name", ("HDTV-1080p", true, null));

        var config = NewConfig.Radarr() with
        {
            QualityProfiles =
            [
                new QualityProfileConfig { TrashId = "qp-shared", Name = "Any" },
                new QualityProfileConfig { TrashId = "qp-shared", Name = "Arabic" },
            ],
        };

        var sut = CreatePlanBuilder(config);

        var plan = sut.Build();

        plan.QualityProfiles.Should().HaveCount(2);
        plan.QualityProfiles.Select(p => p.Name).Should().BeEquivalentTo("Any", "Arabic");
        plan.QualityProfiles.Should()
            .AllBeOfType<PlannedQualityProfile.GuideBacked>()
            .And.OnlyContain(p =>
                ((PlannedQualityProfile.GuideBacked)p).Resource.TrashId == "qp-shared"
            );
    }
}
