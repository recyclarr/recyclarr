using Autofac;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Recyclarr.Server.Features.Sync.GetResults;
using Recyclarr.Server.Persistence;
using Recyclarr.Server.TestLibrary;
using Refit;
using GeneratedOutcomeCounts = Recyclarr.Client.V1.OutcomeCountsResponse;
using ISyncApi = Recyclarr.Client.V1.ISyncApi;

namespace Recyclarr.Server.Tests.Persistence;

/// <summary>
/// Syncs finished before the server stored outcome counts report them after the upgrade, so older
/// history does not look free of warnings and notes.
/// </summary>
internal sealed class SyncJobOutcomeCountsMigrationTest
{
    private const string LastMigrationBeforeOutcomeCounts = "20261207032059_AddSignInModes";

    [Test]
    public async Task Results_stored_before_the_upgrade_report_their_outcome_counts()
    {
        using var database = ServerDatabase.InMemory();
        await SeedBeforeUpgrade(database);

        await using var server = Server(database);
        using var client = server.CreateClient();

        var response = await RestService.For<ISyncApi>(client).JobsGet(status: null, trigger: null);

        response.Content.Should().NotBeNull();
        response
            .Content.Jobs.Should()
            .ContainSingle()
            .Which.InstanceResults.Select(x => (x.Name, x.OutcomeCounts))
            .Should()
            .BeEquivalentTo([
                (
                    "finished",
                    new GeneratedOutcomeCounts
                    {
                        Error = 1,
                        Warning = 1,
                        Info = 2,
                    }
                ),
                ("stopped", null),
            ]);
    }

    private static InProcessServer Server(ServerDatabase database)
    {
        var server = new InProcessServer();
        server.Configure(b => b.RegisterInstance(database).ExternallyOwned());
        return server;
    }

    private static async Task SeedBeforeUpgrade(ServerDatabase database)
    {
        await using var db = DatabaseContextFactory.Server(database).CreateDbContext();
        await db.GetService<IMigrator>().MigrateAsync(LastMigrationBeforeOutcomeCounts);

        var jobId = Guid.NewGuid();
        var stamp = new DateTimeOffsetToBinaryConverter().ConvertToProvider(DateTimeOffset.UtcNow);
        await db.Database.ExecuteSqlRawAsync(
            "INSERT INTO Instances (Id, Name) VALUES (1, 'finished'), (2, 'stopped')"
        );
        await db.Database.ExecuteSqlRawAsync(
            "INSERT INTO SyncJobs (Id, \"Trigger\", Status, CreatedAt, FinishedAt, Preview) "
                + "VALUES ({0}, 'Manual', 'Interrupted', {1}, {1}, 0)",
            jobId,
            stamp!
        );
        await db.Database.ExecuteSqlRawAsync(
            "INSERT INTO SyncJobInstances (JobId, Ordinal, InstanceId, Status, ResultJson) "
                + "VALUES ({0}, 0, 1, 'Partial', {1}), ({0}, 1, 2, 'Interrupted', NULL)",
            jobId,
            StoredInstanceResult.Serialize(FinishedResult())
        );
    }

    // One outcome of each severity in pipelines and planning, plus outcome data with a `severity`
    // key of its own that must not count.
    private static RadarrInstanceResultsResponse FinishedResult() =>
        new()
        {
            Name = "finished",
            Status = SyncCompletionStatus.Partial,
            PlanningOutcomes = [Outcome(OutcomeSeverity.Info)],
            Pipelines = new RadarrPipelinesResponse
            {
                CustomFormats = new CustomFormatPipelineResponse
                {
                    Status = PipelineStatus.Partial,
                    Outcomes = [Outcome(OutcomeSeverity.Error), Outcome(OutcomeSeverity.Warning)],
                    Items = [],
                    Deletes = [],
                },
                Naming = new RadarrNamingPipelineResponse
                {
                    Status = PipelineStatus.Succeeded,
                    Outcomes = [Outcome(OutcomeSeverity.Info)],
                },
            },
        };

    private static OutcomeResponse Outcome(OutcomeSeverity severity) =>
        new()
        {
            Code = "someCode",
            Severity = severity,
            Blocking = false,
            Message = "Something happened.",
            Data = new Dictionary<string, string> { ["severity"] = "error" },
        };
}
