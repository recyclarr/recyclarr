using System.IO.Abstractions;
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

    private void AddGuide<TResource>(string name, TResource resource)
        where TResource : class
    {
        var file = Fs.CurrentDirectory().SubDirectory("guide").File($"{name}.json");
        Fs.AddJsonFile(file, resource, GlobalJsonSerializerSettings.Guide);
        Guide.Files.Register<TResource>([file]);
    }
}
