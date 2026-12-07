using System.Security.Cryptography;
using System.Text;

namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// The identity one sign-in mode signs users in as, in the form its fingerprint is computed from.
/// <see cref="Input"/> is null when the mode is off.
/// </summary>
internal sealed record SignInIdentity(SignInMode Mode, string? Input);

/// <summary>
/// Ends a sign-in mode's browser sessions when the server starts with a different identity for
/// that mode than the one its sessions were issued for, or with the mode turned off (ADR-040).
/// Sessions of other modes are not affected.
/// </summary>
/// <remarks>
/// The database keeps only a salted PBKDF2 hash of each identity, so a stolen database does not
/// reveal a password, and comparing costs one slow hash per mode per startup. Runs once, after the
/// database migrations and before the server accepts requests.
/// </remarks>
internal sealed class SignInIdentityCheck(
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
        foreach (var identity in settings.Identities)
        {
            Check(identity);
        }

        sessions.DeleteExpired(settings.SessionLifetime);
    }

    private void Check(SignInIdentity identity)
    {
        var stored = sessions.ReadFingerprint(identity.Mode);

        if (identity.Input is null)
        {
            if (stored is not null)
            {
                log.Information(
                    "{Mode} sign-in is off; ending its browser sessions",
                    identity.Mode
                );
                sessions.ResetSessions(identity.Mode, fingerprint: null);
            }

            return;
        }

        if (stored is not null && Matches(stored, identity.Input))
        {
            return;
        }

        if (stored is not null)
        {
            log.Information(
                "The {Mode} sign-in identity changed; ending its browser sessions",
                identity.Mode
            );
        }

        var salt = RandomNumberGenerator.GetBytes(SaltLength);
        sessions.ResetSessions(
            identity.Mode,
            new SignInFingerprint(salt, Hash(identity.Input, salt))
        );
    }

    private static bool Matches(SignInFingerprint stored, string input) =>
        CryptographicOperations.FixedTimeEquals(stored.Hash, Hash(input, stored.Salt));

    private static byte[] Hash(string input, byte[] salt) =>
        Rfc2898DeriveBytes.Pbkdf2(
            Encoding.UTF8.GetBytes(input),
            salt,
            Iterations,
            HashAlgorithmName.SHA256,
            HashLength
        );
}
