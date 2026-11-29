using System.Security.Cryptography;
using System.Text;

namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// Ends every browser session when the server starts with a different local user than the one the
/// sessions were issued for, or with local sign-in turned off (ADR-040).
/// </summary>
/// <remarks>
/// The database keeps only a salted PBKDF2 hash of the username and password, so a stolen
/// database does not reveal the password, and comparing costs one slow hash per startup. Runs once,
/// after the database migrations and before the server accepts requests.
/// </remarks>
internal sealed class LocalUserCheck(
    SignInSettings settings,
    IBrowserSessionStore sessions,
    ILogger log
)
{
    // OWASP's current recommendation for PBKDF2-HMAC-SHA256.
    private const int Iterations = 600_000;
    private const int SaltLength = 16;
    private const int HashLength = 32;

    public void Run()
    {
        var stored = sessions.ReadLocalUserFingerprint();
        var user = settings.LocalUser;

        if (user is null)
        {
            if (stored is not null)
            {
                log.Information("Local sign-in is off; ending all browser sessions");
                sessions.ResetSessions(fingerprint: null);
            }

            return;
        }

        if (stored is not null && Matches(stored, user))
        {
            sessions.DeleteExpired(settings.SessionLifetime);
            return;
        }

        if (stored is not null)
        {
            log.Information("The local sign-in user changed; ending all browser sessions");
        }

        var salt = RandomNumberGenerator.GetBytes(SaltLength);
        sessions.ResetSessions(new LocalUserFingerprint(salt, Hash(user, salt)));
    }

    private static bool Matches(LocalUserFingerprint stored, LocalUser user) =>
        CryptographicOperations.FixedTimeEquals(stored.Hash, Hash(user, stored.Salt));

    // The separator keeps "ab" + "c" and "a" + "bc" apart; a username cannot contain NUL.
    private static byte[] Hash(LocalUser user, byte[] salt) =>
        Rfc2898DeriveBytes.Pbkdf2(
            Encoding.UTF8.GetBytes($"{user.Username}\0{user.Password}"),
            salt,
            Iterations,
            HashAlgorithmName.SHA256,
            HashLength
        );
}
