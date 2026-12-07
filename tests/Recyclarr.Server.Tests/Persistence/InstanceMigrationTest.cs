using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Recyclarr.Server.Persistence;
using Recyclarr.Server.Sync;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Tests.Persistence;

// Sync job history written before instance rows existed (ADR-042) must read back with the same
// instance names after the upgrade.
internal sealed class InstanceMigrationTest
{
    private const string LastMigrationBeforeInstances = "20261129214751_AddBrowserSessions";

    [Test]
    public async Task Job_history_keeps_its_instance_names_across_the_upgrade()
    {
        using var database = ServerDatabase.InMemory();
        var factory = DatabaseContextFactory.Server(database);
        var jobId = Guid.NewGuid();

        await using (var db = factory.CreateDbContext())
        {
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(LastMigrationBeforeInstances);
            await db.Database.ExecuteSqlRawAsync(
                "INSERT INTO SyncJobs (Id, Trigger, Status, CreatedAt, Service, Instances, Preview) "
                    + "VALUES ({0}, 'Manual', 'Succeeded', {1}, 'Sonarr', {2}, 0)",
                jobId,
                new DateTimeOffsetToBinaryConverter().ConvertToProvider(DateTimeOffset.UnixEpoch),
                """["sonarr-main","SONARR-4K"]"""
            );
            await db.Database.ExecuteSqlRawAsync(
                "INSERT INTO SyncJobInstances (JobId, Ordinal, Name, Status) VALUES "
                    + "({0}, 0, 'sonarr-main', 'Succeeded'), ({0}, 1, 'sonarr-4k', 'Failed')",
                jobId
            );
            await migrator.MigrateAsync();
        }

        var store = new DatabaseSyncJobStore(
            factory,
            new DatabaseInstanceStore(factory, Substitute.For<ILogger>()),
            TimeProvider.System
        );
        var job = store.Get(new JobId { Value = jobId });

        job.Should().NotBeNull();
        job.Request.Should()
            .BeEquivalentTo(
                new ServerSyncSettings(
                    SupportedServices.Sonarr,
                    ["sonarr-main", "sonarr-4k"],
                    Preview: false
                ),
                o => o.WithStrictOrdering()
            );
        job.Progress.Instances.Select(x => x.Name).Should().Equal("sonarr-main", "sonarr-4k");
    }

    // API instances stored before they could be disabled always synced, so they stay enabled.
    [Test]
    public async Task Stored_api_instances_stay_enabled_across_the_upgrade()
    {
        using var database = ServerDatabase.InMemory();
        var factory = DatabaseContextFactory.Server(database);

        await using (var db = factory.CreateDbContext())
        {
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync("20261130224519_AddInstances");
            await db.Database.ExecuteSqlRawAsync(
                "INSERT INTO Instances (Id, Name) VALUES (1, 'films')"
            );
            await db.Database.ExecuteSqlRawAsync(
                "INSERT INTO ApiInstances (InstanceId, Service, BaseUrl, ApiKey) "
                    + "VALUES (1, 'Radarr', 'http://films:7878', 'key')"
            );
            await migrator.MigrateAsync();
        }

        new DatabaseInstanceStore(factory, Substitute.For<ILogger>())
            .GetAll()
            .Should()
            .ContainSingle()
            .Which.Enabled.Should()
            .BeTrue();
    }
}
