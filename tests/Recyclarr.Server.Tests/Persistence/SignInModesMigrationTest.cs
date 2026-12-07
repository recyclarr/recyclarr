using System.Net;
using Autofac;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Persistence;
using Recyclarr.Server.TestLibrary;

namespace Recyclarr.Server.Tests.Persistence;

/// <summary>
/// Browsers signed in before sessions recorded their sign-in mode stay signed in after the
/// upgrade: their sessions become local sessions, and the stored local user fingerprint still
/// identifies the same user. The upgrade runs through server startup with OIDC also on, whose
/// identity check would end the sessions if the upgrade gave them the wrong mode.
/// </summary>
internal sealed class SignInModesMigrationTest
{
    private const string LastMigrationBeforeSignInModes = "20261205223216_AddApiInstanceEnabled";
    private const string Username = "robert";
    private const string Password = "correct horse battery";

    [Test]
    public async Task Sessions_from_before_the_upgrade_stay_signed_in_as_local_sessions()
    {
        var fingerprint = await LocalUserFingerprint();
        using var database = ServerDatabase.InMemory();
        var token = BrowserSessionCookie.NewToken();
        await SeedBeforeUpgrade(database, BrowserSessionCookie.Hash(token), fingerprint);

        await using var server = Server(database);
        server.Env.Set("RECYCLARR_AUTH_OIDC_ISSUER", "https://id.example.com");
        server.Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_ID", "recyclarr");
        server.Env.Set("RECYCLARR_AUTH_OIDC_CLIENT_SECRET", "oidc-client-secret");
        server.Env.Set(
            "RECYCLARR_AUTH_OIDC_REDIRECT_URL",
            "https://recyclarr.example.com/api/v1/auth/oidc/callback"
        );
        using var client = server.CreateClient();
        client.DefaultRequestHeaders.Authorization = null;
        client.DefaultRequestHeaders.Add("Cookie", $"{BrowserSessionCookie.Name}={token}");

        var response = await client.GetAsync(new Uri("/api/v1/auth/session", UriKind.Relative));

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    // The fingerprint a current server stores for the local user, so the seeded database holds
    // one the startup check accepts without this test repeating how it is computed.
    private static async Task<SignInFingerprint> LocalUserFingerprint()
    {
        using var database = ServerDatabase.InMemory();
        await using (var server = Server(database))
        {
            using var client = server.CreateClient();
            await client.GetAsync(new Uri("/api/v1/auth/sign-in-options", UriKind.Relative));
        }

        var store = new DatabaseBrowserSessionStore(
            DatabaseContextFactory.Server(database),
            TimeProvider.System
        );
        var fingerprint = store.ReadFingerprint(SignInMode.Local);
        fingerprint.Should().NotBeNull();
        return fingerprint;
    }

    private static async Task SeedBeforeUpgrade(
        ServerDatabase database,
        byte[] tokenHash,
        SignInFingerprint fingerprint
    )
    {
        await using var db = DatabaseContextFactory.Server(database).CreateDbContext();
        await db.GetService<IMigrator>().MigrateAsync(LastMigrationBeforeSignInModes);
        var stamp = new DateTimeOffsetToBinaryConverter().ConvertToProvider(DateTimeOffset.UtcNow);
        await db.Database.ExecuteSqlRawAsync(
            "INSERT INTO BrowserSessions (Id, TokenHash, Username, CreatedAt, LastUsedAt) "
                + "VALUES ({0}, {1}, {2}, {3}, {3})",
            Guid.NewGuid(),
            tokenHash,
            Username,
            stamp!
        );
        await db.Database.ExecuteSqlRawAsync(
            "INSERT INTO LocalUserFingerprints (Id, Salt, Hash) VALUES (1, {0}, {1})",
            fingerprint.Salt,
            fingerprint.Hash
        );
    }

    private static InProcessServer Server(ServerDatabase database)
    {
        var server = new InProcessServer();
        server.Env.Set("RECYCLARR_AUTH_USERNAME", Username);
        server.Env.Set("RECYCLARR_AUTH_PASSWORD", Password);
        server.Configure(b => b.RegisterInstance(database).ExternallyOwned());
        return server;
    }
}
