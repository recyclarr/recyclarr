using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Persistence;

namespace Recyclarr.Server.Tests.Persistence;

// Browsers signed in before sessions recorded their sign-in mode stay signed in after the upgrade,
// and the stored local user fingerprint still identifies the same user, so the next startup does
// not end their sessions.
internal sealed class SignInModesMigrationTest
{
    private const string LastMigrationBeforeSignInModes = "20261205223216_AddApiInstanceEnabled";

    [Test]
    public async Task Existing_sessions_and_fingerprint_become_local_across_the_upgrade()
    {
        using var database = ServerDatabase.InMemory();
        var factory = DatabaseContextFactory.Server(database);
        byte[] tokenHash = [1, 2, 3];
        byte[] salt = [4, 5, 6];
        byte[] hash = [7, 8, 9];
        var now = DateTimeOffset.UtcNow;

        await using (var db = factory.CreateDbContext())
        {
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(LastMigrationBeforeSignInModes);
            var stamp = new DateTimeOffsetToBinaryConverter().ConvertToProvider(now);
            await db.Database.ExecuteSqlRawAsync(
                "INSERT INTO BrowserSessions (Id, TokenHash, Username, CreatedAt, LastUsedAt) "
                    + "VALUES ({0}, {1}, 'robert', {2}, {2})",
                Guid.NewGuid(),
                tokenHash,
                stamp!
            );
            await db.Database.ExecuteSqlRawAsync(
                "INSERT INTO LocalUserFingerprints (Id, Salt, Hash) VALUES (1, {0}, {1})",
                salt,
                hash
            );
            await migrator.MigrateAsync();
        }

        var store = new DatabaseBrowserSessionStore(factory, TimeProvider.System);

        var session = store.FindActive(tokenHash, TimeSpan.FromDays(1));

        session.Should().NotBeNull();
        session.Username.Should().Be("robert");
        store
            .ReadFingerprint(SignInMode.Local)
            .Should()
            .BeEquivalentTo(new SignInFingerprint(salt, hash));
        store.ReadFingerprint(SignInMode.Oidc).Should().BeNull();
    }
}
