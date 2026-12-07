using System.Security.Cryptography;
using System.Text;

namespace Recyclarr.Server.Api.Auth.Oidc;

/// <summary>
/// One OIDC sign-in between the start request and the provider's callback.
/// <see cref="BrowserBinding"/> is the SHA-256 hash of the attempt cookie's token, so only the
/// browser that started the attempt can finish it.
/// </summary>
internal sealed record PendingOidcSignIn(
    OidcAttemptSecrets Secrets,
    byte[] BrowserBinding,
    string? ReturnTo,
    DateTimeOffset Started
);

/// <summary>
/// OIDC sign-ins in progress, kept in memory for <see cref="Lifetime"/> (ADR-040). A restart drops
/// them; the user starts again.
/// </summary>
/// <remarks>
/// Parallel callers share this singleton. One lock covers every read and change, so the capacity
/// check and the insert that depends on it are one step, and an attempt is handed out at most
/// once: of several callbacks for one attempt, exactly one gets it. <see cref="Capacity"/> bounds
/// the memory anonymous start requests can take; raise it if one server ever needs more parallel
/// sign-ins.
/// </remarks>
internal sealed class PendingOidcSignIns(TimeProvider time)
{
    public const int Capacity = 100;
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(10);

    private readonly Dictionary<string, PendingOidcSignIn> _attempts =
    [
        with(StringComparer.Ordinal),
    ];
    private readonly Lock _gate = new();

    /// <summary>
    /// Records an attempt. Null means it was recorded; otherwise the store is full and the value is
    /// how long until the oldest attempt expires and frees a place.
    /// </summary>
    public TimeSpan? TryAdd(PendingOidcSignIn attempt)
    {
        lock (_gate)
        {
            var now = time.GetUtcNow();
            ForgetExpired(now);
            if (_attempts.Count >= Capacity)
            {
                return _attempts.Values.Min(x => x.Started) + Lifetime - now;
            }

            _attempts.Add(attempt.Secrets.State, attempt);
            return null;
        }
    }

    public void Remove(string state)
    {
        lock (_gate)
        {
            _attempts.Remove(state);
        }
    }

    /// <summary>
    /// Removes and returns the live attempt for <paramref name="state"/> when the browser presents
    /// the token that started it. A wrong token leaves the attempt in place, so another browser
    /// cannot cancel the real user's sign-in.
    /// </summary>
    public PendingOidcSignIn? TryTake(string state, string browserToken)
    {
        var binding = Hash(browserToken);
        lock (_gate)
        {
            ForgetExpired(time.GetUtcNow());
            if (
                !_attempts.TryGetValue(state, out var attempt)
                || !CryptographicOperations.FixedTimeEquals(attempt.BrowserBinding, binding)
            )
            {
                return null;
            }

            _attempts.Remove(state);
            return attempt;
        }
    }

    public static byte[] Hash(string browserToken) =>
        SHA256.HashData(Encoding.UTF8.GetBytes(browserToken));

    private void ForgetExpired(DateTimeOffset now)
    {
        foreach (var (state, attempt) in _attempts)
        {
            if (now - attempt.Started >= Lifetime)
            {
                _attempts.Remove(state);
            }
        }
    }
}
