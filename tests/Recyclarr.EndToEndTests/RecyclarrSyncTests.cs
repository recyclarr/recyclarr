using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using AwesomeAssertions;
using Recyclarr.Client.V1;
using Refit;
using SizeSnapshot = (double? Min, double? Max, double? Preferred);
using RadarrApi = Recyclarr.Api.Radarr;
using SonarrApi = Recyclarr.Api.Sonarr.V3;
using SonarrV5Api = Recyclarr.Api.Sonarr.V5;
using TimeoutAttribute = TUnit.Core.TimeoutAttribute;

namespace Recyclarr.EndToEndTests;

[InheritsTests]
[ClassDataSource<SonarrV4WithRadarrSession>(Shared = SharedType.PerClass)]
internal sealed class SonarrV4SyncTests(SonarrV4WithRadarrSession session)
    : RecyclarrSyncTests(session);

[InheritsTests]
[ClassDataSource<SonarrV5Session>(Shared = SharedType.PerClass)]
internal sealed class SonarrV5SyncTests(SonarrV5Session session) : RecyclarrSyncTests(session);

/// <summary>
/// Ordered sync scenarios, run once per service variant. Each test continues from the service
/// state the previous test left in the variant's shared <see cref="SyncSession"/>.
/// </summary>
[Explicit]
[NotInParallel]
internal abstract class RecyclarrSyncTests(SyncSession session)
{
    private const string DeleteDisabledConfig = "recyclarr-delete-disabled.yml";

    private static readonly TimeSpan JobPollInterval = TimeSpan.FromMilliseconds(500);

    private static readonly JsonSerializerOptions ResultsJsonOptions = new()
    {
        WriteIndented = true,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    private RecyclarrTestHarness Harness => session.Harness;

    [Test]
    [Timeout(60_000)]
    public async Task Order1_initial_sync_creates_expected_state(CancellationToken ct)
    {
        if (session.SonarrV5)
        {
            session.UnmanagedProfileSizesBeforeSync = await GetHdtv1080PSizesByProfile(ct);
        }

        await SyncSucceeds(ct);

        if (session.SonarrV5)
        {
            await VerifySonarrV5ProfileSizes(ct);
        }
        else
        {
            await WaitForQualityDefinitionUpdates(ct);
            await VerifySonarrV4QualityDefinitions(ct);
        }

        await VerifySonarrState(ct);
        if (Harness.HasRadarr)
        {
            await VerifyRadarrState(ct);
        }
    }

    [Test]
    [DependsOn(nameof(Order1_initial_sync_creates_expected_state))]
    [Timeout(60_000)]
    public async Task Order2_resync_is_idempotent(CancellationToken ct)
    {
        await SyncSucceeds(ct);

        var sonarrCfNames = (
            await Harness.SonarrApi<SonarrApi.ICustomFormatApi>().CustomformatGet(ct)
        ).Select(cf => cf.Name);
        sonarrCfNames
            .Should()
            .Contain(
                ["Bad Dual Groups", "No-RlsGroup", "Obfuscated", "E2E-SonarrCustom"],
                "CFs should be unchanged after re-sync"
            );

        if (!Harness.HasRadarr)
        {
            return;
        }

        var radarrCfNames = (
            await Harness.RadarrApi<RadarrApi.ICustomFormatApi>().CustomformatGet(ct)
        )
            .Select(cf => cf.Name)
            .ToList();
        radarrCfNames
            .Should()
            .Contain(
                [
                    "Hybrid-OVERRIDE",
                    "E2E-TestFormat",
                    "E2E-GroupCF1",
                    "E2E-GroupCF3",
                    "x265 (HD)",
                    "AMZN",
                ],
                "CFs should be unchanged after re-sync"
            );
        radarrCfNames
            .Should()
            .NotContain("E2E-GroupCF2", "excluded CF should remain absent after re-sync");
    }

    [Test]
    [DependsOn(nameof(Order2_resync_is_idempotent))]
    [Timeout(60_000)]
    public async Task Order3_resync_restores_renamed_custom_format(CancellationToken ct)
    {
        var cfApi = Harness.SonarrApi<SonarrApi.ICustomFormatApi>();

        // Rename a CF directly in Sonarr (simulates manual edit or service-side change)
        var sonarrCfs = await cfApi.CustomformatGet(ct);
        var obfuscatedId = sonarrCfs.First(cf => cf.Name == "Obfuscated").Id!.Value;
        // Fetch full resource by ID (list endpoint returns minimal data insufficient for PUT)
        var obfuscatedCf = await Harness
            .SonarrApi<ISonarrCustomFormatByIdApi>()
            .CustomformatGet(obfuscatedId, ct);
        obfuscatedCf.Name = "Obfuscated-RENAMED";
        await cfApi.CustomformatPut(
            obfuscatedId.ToString(CultureInfo.InvariantCulture),
            obfuscatedCf,
            ct
        );

        // Verify rename took effect
        var renamedCfs = await cfApi.CustomformatGet(ct);
        renamedCfs.Should().Contain(cf => cf.Name == "Obfuscated-RENAMED");

        // Run sync - should restore original name via ID-first matching
        await SyncSucceeds(ct);

        // Verify name restored
        var restoredCfs = await cfApi.CustomformatGet(ct);
        restoredCfs
            .Should()
            .Contain(
                cf => cf.Name == "Obfuscated",
                "CF name should be restored via ID-first matching"
            );
        restoredCfs.Should().NotContain(cf => cf.Name == "Obfuscated-RENAMED");
    }

    [Test]
    [DependsOn(nameof(Order3_resync_restores_renamed_custom_format))]
    [Timeout(60_000)]
    public async Task Order4_resync_recreates_deleted_custom_format(CancellationToken ct)
    {
        var cfApi = Harness.SonarrApi<SonarrApi.ICustomFormatApi>();

        // Delete a CF directly in Sonarr (simulates accidental deletion)
        var sonarrCfs = await cfApi.CustomformatGet(ct);
        var badDualCf = sonarrCfs.First(cf => cf.Name == "Bad Dual Groups");
        await cfApi.CustomformatDelete(badDualCf.Id!.Value, ct);

        // Verify deletion
        var afterDelete = await cfApi.CustomformatGet(ct);
        afterDelete.Should().NotContain(cf => cf.Name == "Bad Dual Groups");

        // Run sync - should detect stale cache and recreate CF
        await SyncSucceeds(ct);

        // Verify CF recreated
        var recreated = await cfApi.CustomformatGet(ct);
        recreated
            .Should()
            .Contain(cf => cf.Name == "Bad Dual Groups", "deleted CF should be recreated");
    }

    [Test]
    [DependsOn(nameof(Order4_resync_recreates_deleted_custom_format))]
    [Timeout(60_000)]
    public async Task Order5_resync_preserves_orphaned_cf_when_delete_disabled(CancellationToken ct)
    {
        // Restart with alternate config that has Obfuscated removed and
        // delete_old_custom_formats: false. Sync state from earlier syncs survives the restart, so
        // the server still knows it owns Obfuscated.
        await Harness.StartServerAsync(DeleteDisabledConfig, ct);
        try
        {
            await SyncSucceeds(ct);
        }
        finally
        {
            await Harness.StartServerAsync(SyncSession.MainConfig, ct);
        }

        // Verify Obfuscated still exists even though it's not in the config
        // This proves the delete toggle prevents deletion of orphaned CFs
        var sonarrCfs = await Harness.SonarrApi<SonarrApi.ICustomFormatApi>().CustomformatGet(ct);
        sonarrCfs
            .Should()
            .Contain(
                cf => cf.Name == "Obfuscated",
                "orphaned CF should be preserved when delete_old_custom_formats is false"
            );
    }

    [Test]
    [DependsOn(nameof(Order5_resync_preserves_orphaned_cf_when_delete_disabled))]
    [Timeout(60_000)]
    public async Task Order6_guide_quality_group_rename_is_idempotent(CancellationToken ct)
    {
        // Replicates the real-world bug: TRaSH Guides renamed a quality group in a guide-synced
        // profile (e.g., "Bluray-1080p" -> "Bluray 1080p") and updated the cutoff to match.
        // Users reported that every sync detected a change and pushed an update, even though
        // Sonarr persisted the rename correctly.
        //
        // The guide profile e2e00000000000000000000000000002 is referenced by trash_id in the
        // YAML config (no explicit qualities: section). The quality items come entirely from the
        // guide JSON. We simulate an upstream guide change by modifying the JSON between syncs.

        var profileApi = Harness.SonarrApi<SonarrApi.IQualityProfileApi>();

        // Verify current state: guide profile has group "Bluray-1080p" from initial sync.
        // This group name collides with the individual quality name "Bluray-1080p" inside it,
        // which is the exact pattern from the TRaSH Guides anime profile.
        var profilesBefore = await profileApi.QualityprofileGet(ct);
        var guideProfile = profilesBefore.First(p => p.Name == "E2E-SonarrGuideOverride");
        guideProfile
            .Items!.Should()
            .Contain(
                i => i.Quality == null && i.Name == "Bluray-1080p",
                "guide profile should have 'Bluray-1080p' group before guide update"
            );

        // Simulate upstream guide change: rename group and update cutoff (exactly what
        // TRaSH Guides commit 68b78c23d + c84cdb71b did for the anime profile)
        var guideJsonPath = Path.Combine(
            Harness.AppDataDir.FullName,
            "trash-guides-override",
            "docs",
            "Sonarr",
            "quality-profiles",
            "e2e-test-profile.json"
        );
        // Rename the group from "Bluray-1080p" (hyphen, same as the quality name)
        // to "Bluray 1080p" (space, distinct from quality name). This is exactly what
        // TRaSH Guides commits 68b78c23d + c84cdb71b did for the anime profile.
        var updatedGuideJson = """
            {
              "trash_id": "e2e00000000000000000000000000002",
              "name": "E2E-GuideSonarrProfile",
              "trash_description": "E2E test quality profile for Sonarr guide-synced QP testing",
              "group": 1,
              "upgradeAllowed": true,
              "cutoff": "Bluray 1080p",
              "minFormatScore": 0,
              "cutoffFormatScore": 10000,
              "minUpgradeFormatScore": 75,
              "language": "Original",
              "trash_quality_definition": { "e2e": "e2e00000000000000000000000000020" },
              "items": [
                { "name": "Unknown", "allowed": false },
                { "name": "SDTV", "allowed": false },
                { "name": "DVD", "allowed": false },
                { "name": "HDTV-720p", "allowed": false },
                {
                  "name": "WEB 720p",
                  "allowed": false,
                  "items": ["WEBDL-720p", "WEBRip-720p"]
                },
                { "name": "Bluray-720p", "allowed": false },
                { "name": "HDTV-1080p", "allowed": true },
                {
                  "name": "WEB 1080p",
                  "allowed": true,
                  "items": ["WEBDL-1080p", "WEBRip-1080p"]
                },
                {
                  "name": "Bluray 1080p",
                  "allowed": true,
                  "items": ["Bluray-1080p Remux", "Bluray-1080p"]
                },
                { "name": "Raw-HD", "allowed": false }
              ],
              "formatItems": {}
            }
            """;
        await File.WriteAllTextAsync(guideJsonPath, updatedGuideJson, ct);

        // First sync after guide change: should detect and apply the group rename
        await SyncSucceeds(ct);

        // Verify the group rename persisted in Sonarr
        var profilesAfter = await profileApi.QualityprofileGet(ct);
        var updatedProfile = profilesAfter.First(p => p.Name == "E2E-SonarrGuideOverride");
        updatedProfile
            .Items!.Should()
            .Contain(
                i => i.Quality == null && i.Name == "Bluray 1080p",
                "Sonarr should persist the group rename from 'Bluray-1080p' to 'Bluray 1080p'"
            );
        updatedProfile
            .Items!.Should()
            .NotContain(
                i => i.Quality == null && i.Name == "Bluray-1080p",
                "old group name 'Bluray-1080p' should no longer exist as a group"
            );

        // Second sync (same guide data): should detect NO changes (idempotency).
        // This is the actual bug: if the comparison logic doesn't stabilize after
        // a guide-driven group rename, every sync pushes an unnecessary update.
        var resyncResults = await SyncSucceeds(ct);
        var because =
            "re-sync should detect no changes after guide-driven group rename; results:\n"
            + Describe(resyncResults);
        var pipelines = resyncResults
            .Instances.OfType<SyncInstanceResultsResponseSonarr>()
            .Should()
            .ContainSingle()
            .Which.Pipelines;
        pipelines
            .CustomFormats?.Items.Should()
            .NotBeEmpty(because)
            .And.OnlyContain(x => x.Action == ResourceAction.Unchanged, because);
        var qualityProfiles = pipelines.QualityProfiles;
        qualityProfiles.Should().NotBeNull(because);
        qualityProfiles
            .Items.Should()
            .NotBeEmpty(because)
            .And.OnlyContain(x => x.Action == ResourceAction.Unchanged, because);
        qualityProfiles
            .Items.Should()
            .OnlyContain(x => x.CustomFormatScores.Count > 0, "every profile score is reported");
    }

    // An API instance holds only connection settings, so its sync must change nothing on the
    // service it points at (ADR-041). 127.0.0.1 names the same Sonarr as the YAML instance's
    // localhost URL without sharing its base URL.
    [Test]
    [DependsOn(nameof(Order6_guide_quality_group_rename_is_idempotent))]
    [Timeout(60_000)]
    public async Task Order7_api_instance_syncs_without_changing_the_service(CancellationToken ct)
    {
        var baseUrl = new UriBuilder(Harness.SonarrUrl) { Host = "127.0.0.1" }.Uri;
        ContentOf(
            await Harness.Instances.InstancesPost(
                new CreateInstanceRequest
                {
                    Name = "sonarr_api",
                    Service = SupportedServices.Sonarr,
                    BaseUrl = baseUrl.ToString().TrimEnd('/'),
                    ApiKey = RecyclarrTestHarness.ServiceApiKey,
                },
                ct
            )
        );

        var results = await SyncSucceeds(
            new CreateSyncJobRequest { Instances = ["sonarr_api"] },
            ct
        );
        var instance = ContentOf(await Harness.Instances.InstancesGet("sonarr_api", ct));
        await Harness.Instances.InstancesDelete("sonarr_api", ct);

        var pipelines = results
            .Instances.OfType<SyncInstanceResultsResponseSonarr>()
            .Should()
            .ContainSingle()
            .Which.Pipelines;
        var because =
            "an API instance with only connection settings changes nothing; results:\n"
            + Describe(results);
        pipelines.CustomFormats?.Items.Should().BeEmpty(because);
        pipelines.CustomFormats?.Deletes.Should().BeEmpty(because);
        pipelines.QualityProfiles?.Items.Should().BeEmpty(because);
        pipelines.QualitySizes.Should().BeNull(because);
        pipelines.Naming.Should().BeNull(because);
        pipelines.MediaManagement.Should().BeNull(because);
        instance.LastSync?.ServiceVersion.Should().NotBeNullOrEmpty();
    }

    /// <summary>
    /// Runs a sync job for every configured instance and requires it to succeed completely. The
    /// failure message carries the full job results so diagnostics are visible in test output.
    /// </summary>
    private Task<SyncJobResultsResponse> SyncSucceeds(CancellationToken ct) =>
        SyncSucceeds(
            Harness.HasRadarr
                ? new CreateSyncJobRequest()
                : new CreateSyncJobRequest { Instances = ["sonarr_main"] },
            ct
        );

    private async Task<SyncJobResultsResponse> SyncSucceeds(
        CreateSyncJobRequest request,
        CancellationToken ct
    )
    {
        var sync = Harness.Sync;
        var created = ContentOf(await sync.JobsPost(request, ct));

        while (true)
        {
            using var job = await sync.JobsGet(created.Id, ct);
            if (ContentOf(job).Status is not ("Pending" or "Running"))
            {
                break;
            }

            await Task.Delay(JobPollInterval, ct);
        }

        var results = ContentOf(await sync.Results(created.Id, ct));
        results
            .Status.Should()
            .Be(SyncCompletionStatus.Succeeded, "sync results:\n" + Describe(results));
        return results;
    }

    private static T ContentOf<T>(IApiResponse<T> response)
    {
        if (response.Error is not null)
        {
            throw response.Error;
        }

        return response.Content
            ?? throw new InvalidOperationException("The server returned an empty body.");
    }

    private static string Describe(SyncJobResultsResponse results)
    {
        return JsonSerializer.Serialize(results, ResultsJsonOptions);
    }

    private async Task<IReadOnlyDictionary<string, SizeSnapshot>> GetHdtv1080PSizesByProfile(
        CancellationToken ct
    )
    {
        var profiles = await Harness
            .SonarrApi<SonarrV5Api.IQualityProfileApi>()
            .QualityprofileGet(ct);

        return profiles.ToDictionary(
            p => p.Name!,
            p =>
            {
                var item = p.Items!.SelectMany(i => i.Quality is null ? i.Items ?? [] : [i])
                    .First(i => i.Quality!.Name == "HDTV-1080p");
                return (SizeSnapshot)(item.MinSize, item.MaxSize, item.PreferredSize);
            }
        );
    }

    // Precedence on Sonarr v5: profile YAML > guide profile reference > instance setting.
    // Profiles absent from `quality_profiles` keep their sizes.
    private async Task VerifySonarrV5ProfileSizes(CancellationToken ct)
    {
        var after = await GetHdtv1080PSizesByProfile(ct);

        after
            .Should()
            .ContainKey("HD-1080p")
            .WhoseValue.Should()
            .Be((6, 60, 40), "the profile's YAML quality_definition wins");
        after
            .Should()
            .ContainKey("E2E-SonarrGuideOverride")
            .WhoseValue.Should()
            .Be((7, 70, 35), "the guide profile's reference wins over instance");
        after
            .Should()
            .ContainKey("E2E-GuideOnlyProfile")
            .WhoseValue.Should()
            .Be((5, 50, 30), "the instance quality_definition applies");

        // Sonarr ships a default "HD-1080p" profile, which the config manages
        string[] managed = ["HD-1080p", "E2E-SonarrGuideOverride", "E2E-GuideOnlyProfile"];
        var unmanaged = session.UnmanagedProfileSizesBeforeSync.Where(x =>
            !managed.Contains(x.Key)
        );
        foreach (var (name, before) in unmanaged)
        {
            after
                .Should()
                .ContainKey(name)
                .WhoseValue.Should()
                .Be(before, $"unmanaged profile '{name}' must keep its sizes");
        }
    }

    private async Task VerifySonarrV4QualityDefinitions(CancellationToken ct)
    {
        var qualityDefs = await Harness
            .SonarrApi<SonarrApi.IQualityDefinitionApi>()
            .QualitydefinitionGet(ct);
        var hdtv1080P = qualityDefs.First(q => q.Quality?.Name == "HDTV-1080p");
        hdtv1080P.MinSize.Should().Be(5);
        hdtv1080P.MaxSize.Should().Be(50);
        hdtv1080P.PreferredSize.Should().Be(30);

        var bluray1080P = qualityDefs.First(q => q.Quality?.Name == "Bluray-1080p");
        bluray1080P.MinSize.Should().Be(50.4m);
    }

    private async Task VerifySonarrState(CancellationToken ct)
    {
        var profiles = await Harness
            .SonarrApi<SonarrApi.IQualityProfileApi>()
            .QualityprofileGet(ct);

        // User-defined quality profile
        profiles.Select(p => p.Name).Should().Contain("HD-1080p");
        profiles.First(p => p.Name == "HD-1080p").MinUpgradeFormatScore.Should().Be(100);

        // Guide-synced quality profile with config overrides
        var guideSonarrProfile = profiles.FirstOrDefault(p => p.Name == "E2E-SonarrGuideOverride");
        guideSonarrProfile
            .Should()
            .NotBeNull("guide-synced profile should exist with overridden name");
        guideSonarrProfile
            .MinUpgradeFormatScore.Should()
            .Be(150, "config override should take precedence");
        guideSonarrProfile
            .UpgradeAllowed.Should()
            .BeTrue("guide value should be preserved when not overridden");

        // Guide-only profile (tests pure inheritance - no config overrides)
        var guideOnlyProfile = profiles.FirstOrDefault(p => p.Name == "E2E-GuideOnlyProfile");
        guideOnlyProfile.Should().NotBeNull("guide-only profile should exist with guide name");
        guideOnlyProfile
            .MinUpgradeFormatScore.Should()
            .Be(25, "guide value should be used when no config override");
        guideOnlyProfile.MinFormatScore.Should().Be(10, "guide minFormatScore should be inherited");
        guideOnlyProfile.UpgradeAllowed.Should().BeTrue("guide upgradeAllowed should be inherited");

        var sonarrCfNames = (
            await Harness.SonarrApi<SonarrApi.ICustomFormatApi>().CustomformatGet(ct)
        ).Select(cf => cf.Name);
        string[] expectedSonarrCfs =
        [
            // From YAML custom_formats section
            "Bad Dual Groups",
            "No-RlsGroup",
            "Obfuscated",
            "E2E-SonarrCustom",
            "E2E-SonarrOverride",
            // From CF group (implicit assignment to all guide-backed profiles)
            "E2E-GroupCF1",
            "E2E-GroupCF2",
        ];
        sonarrCfNames.Should().Contain(expectedSonarrCfs);

        // Media naming settings
        var sonarrNaming = await Harness.SonarrApi<SonarrApi.INamingConfigApi>().NamingGet(ct);
        sonarrNaming.RenameEpisodes.Should().BeTrue("rename should be enabled");
        sonarrNaming.SeasonFolderFormat.Should().Be("Season {season:00}");
        sonarrNaming
            .SeriesFolderFormat.Should()
            .Be("{Series CleanTitleWithoutYear} {(Series Year)}");
        sonarrNaming
            .StandardEpisodeFormat.Should()
            .Contain("S{season:00}E{episode:00}", "standard episode format should be set");
        sonarrNaming
            .DailyEpisodeFormat.Should()
            .Contain("{Air-Date}", "daily episode format should be set");
        sonarrNaming
            .AnimeEpisodeFormat.Should()
            .Contain("{absolute:000}", "anime episode format should be set");

        // Media management settings
        var mediaManagement = await Harness
            .SonarrApi<SonarrApi.IMediaManagementConfigApi>()
            .MediamanagementGet(ct);
        mediaManagement
            .DownloadPropersAndRepacks.Should()
            .Be("doNotUpgrade", "propers_and_repacks should be set to do_not_upgrade");
    }

    private async Task VerifyRadarrState(CancellationToken ct)
    {
        var profiles = await Harness
            .RadarrApi<RadarrApi.IQualityProfileApi>()
            .QualityprofileGet(ct);

        // User-defined quality profile
        var hdProfile = profiles.First(p => p.Name == "HD-1080p");
        hdProfile.MinUpgradeFormatScore.Should().Be(200);

        // CFs from entry-level score block (8 CFs assigned via assign_scores_to)
        string[] entryLevelCfNames =
        [
            "Hybrid-OVERRIDE",
            "Remaster",
            "4K Remaster",
            "Criterion Collection",
            "Masters of Cinema",
            "Vinegar Syndrome",
            "Special Edition",
            "E2E-TestFormat",
        ];

        // Entry-level default score (500) on HD-1080p profile
        hdProfile
            .FormatItems!.Where(fi => entryLevelCfNames.Contains(fi.Name))
            .Select(fi => new { fi.Name, fi.Score })
            .Should()
            .BeEquivalentTo(
                entryLevelCfNames.Select(n => new { Name = n, Score = 500 }),
                "entry-level score default should apply when profile has no per-profile score"
            );

        AssertCfGroupGuideDefaultScores(hdProfile);

        // Configured language overrides the guide's "Original"
        profiles
            .Should()
            .ContainSingle(p => p.Name == "HD Bluray + WEB")
            .Which.Language?.Name.Should()
            .Be("Any", "configured language should override the guide language");

        // Guide-synced quality profile with config overrides
        var guideRadarrProfile = profiles.FirstOrDefault(p => p.Name == "E2E-RadarrGuideOverride");
        guideRadarrProfile
            .Should()
            .NotBeNull("guide-synced profile should exist with overridden name");
        guideRadarrProfile
            .MinUpgradeFormatScore.Should()
            .Be(250, "config override should take precedence");
        guideRadarrProfile
            .UpgradeAllowed.Should()
            .BeFalse("config override should take precedence over guide value");
        guideRadarrProfile
            .Language?.Name.Should()
            .Be("English", "language from guide resource should be applied");

        // Per-profile score override (750) wins over entry-level default (500)
        guideRadarrProfile
            .FormatItems!.Where(fi => entryLevelCfNames.Contains(fi.Name))
            .Select(fi => new { fi.Name, fi.Score })
            .Should()
            .BeEquivalentTo(
                entryLevelCfNames.Select(n => new { Name = n, Score = 750 }),
                "per-profile score should override entry-level default"
            );

        AssertCfGroupGuideDefaultScores(guideRadarrProfile);

        // Guide-synced quality profile (tests implicit CF group inclusion)
        var hdBlurayProfile = profiles.FirstOrDefault(p => p.Name == "HD Bluray + WEB");
        hdBlurayProfile.Should().NotBeNull("guide HD Bluray + WEB profile should be created");
        hdBlurayProfile.UpgradeAllowed.Should().BeTrue("guide value should be inherited");

        var radarrCfNames = (
            await Harness.RadarrApi<RadarrApi.ICustomFormatApi>().CustomformatGet(ct)
        )
            .Select(cf => cf.Name)
            .ToList();
        string[] expectedRadarrCfs =
        [
            // From YAML custom_formats section
            "Hybrid-OVERRIDE",
            "Remaster",
            "4K Remaster",
            "Criterion Collection",
            "Masters of Cinema",
            "Vinegar Syndrome",
            "Special Edition",
            "E2E-TestFormat",
            // From E2E override QP formatItems
            "Repack/Proper",
            "LQ",
            // From E2E CF group: CF1 (required) + CF3 (selected); CF2 excluded
            "E2E-GroupCF1",
            "E2E-GroupCF3",
            // From default guide CF groups implicitly included via HD Bluray + WEB profile
            "x265 (HD)", // [Optional] Golden Rule HD
            "AMZN", // [Streaming Services] General
        ];
        radarrCfNames.Should().Contain(expectedRadarrCfs);
        radarrCfNames
            .Should()
            .NotContain("E2E-GroupCF2", "excluded default CF should not be synced");

        var qualityDefs = await Harness
            .RadarrApi<RadarrApi.IQualityDefinitionApi>()
            .QualitydefinitionGet(ct);
        var bluray1080P = qualityDefs.First(q => q.Quality?.Name == "Bluray-1080p");
        bluray1080P.MaxSize.Should().BeNull();
        bluray1080P.PreferredSize.Should().BeNull();

        var hdtv1080P = qualityDefs.First(q => q.Quality?.Name == "HDTV-1080p");
        hdtv1080P.MinSize.Should().Be(0);
        hdtv1080P.MaxSize.Should().Be(100);
        hdtv1080P.PreferredSize.Should().Be(50);

        var webdl1080P = qualityDefs.First(q => q.Quality?.Name == "WEBDL-1080p");
        webdl1080P.MinSize.Should().Be(12.5m);

        // Media naming settings
        var radarrNaming = await Harness.RadarrApi<RadarrApi.INamingConfigApi>().NamingGet(ct);
        radarrNaming.RenameMovies.Should().BeTrue("rename should be enabled");
        radarrNaming
            .MovieFolderFormat.Should()
            .Be(
                "{Movie CleanTitle} ({Release Year})",
                "folder format should match guide 'default'"
            );
        radarrNaming
            .StandardMovieFormat.Should()
            .Contain("{Movie CleanTitle}", "standard movie format should be set from guide");

        // Media management settings
        var mediaManagement = await Harness
            .RadarrApi<RadarrApi.IMediaManagementConfigApi>()
            .MediamanagementGet(ct);
        mediaManagement
            .DownloadPropersAndRepacks.Should()
            .Be("doNotPrefer", "propers_and_repacks should be set to do_not_prefer");
    }

    // CF group assigns required (CF1) + selected (CF3) to this profile with no explicit
    // score, so both fall back to `trash_scores.default` from their CF JSON fixtures.
    private static void AssertCfGroupGuideDefaultScores(RadarrApi.QualityProfileResource profile)
    {
        profile
            .FormatItems!.Where(fi => fi.Name is "E2E-GroupCF1" or "E2E-GroupCF3")
            .Select(fi => new { fi.Name, fi.Score })
            .Should()
            .BeEquivalentTo(
                [
                    new { Name = "E2E-GroupCF1", Score = 150 },
                    new { Name = "E2E-GroupCF3", Score = 350 },
                ],
                "guide default score should apply when assign_scores_to omits score"
            );

        // CF group excludes CF2 via the `exclude` list, so it must not be scored on this profile
        profile
            .FormatItems!.Should()
            .NotContain(
                fi => fi.Name == "E2E-GroupCF2" && fi.Score != 0,
                "CF group: excluded default CF should not be scored"
            );
    }

    private async Task WaitForQualityDefinitionUpdates(CancellationToken ct)
    {
        var timeout = TimeSpan.FromSeconds(10);
        var pollInterval = TimeSpan.FromMilliseconds(500);
        var deadline = DateTime.UtcNow + timeout;

        while (DateTime.UtcNow < deadline)
        {
            var sonarrDefs = await Harness
                .SonarrApi<SonarrApi.IQualityDefinitionApi>()
                .QualitydefinitionGet(ct);
            var sonarrHdtv = sonarrDefs.FirstOrDefault(q => q.Quality?.Name == "HDTV-1080p");
            if (sonarrHdtv?.MinSize is 5)
            {
                break;
            }

            await Task.Delay(pollInterval, ct);
        }

        while (Harness.HasRadarr && DateTime.UtcNow < deadline)
        {
            var radarrDefs = await Harness
                .RadarrApi<RadarrApi.IQualityDefinitionApi>()
                .QualitydefinitionGet(ct);
            var radarrHdtv = radarrDefs.FirstOrDefault(q => q.Quality?.Name == "HDTV-1080p");
            if (radarrHdtv?.MinSize is 0)
            {
                break;
            }

            await Task.Delay(pollInterval, ct);
        }
    }
}
