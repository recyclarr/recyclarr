namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// A signed-in browser (ADR-040).
/// </summary>
internal sealed record BrowserSession(Guid Id, string Username);

/// <summary>
/// A salted, slow hash of the local user's username and password; see
/// <see cref="LocalUserCheck"/>.
/// </summary>
internal sealed record LocalUserFingerprint(byte[] Salt, byte[] Hash);

/// <summary>
/// Stored browser sessions, addressed by the SHA-256 hash of their token. Callers hash the token;
/// the store never sees it.
/// </summary>
internal interface IBrowserSessionStore
{
    void Create(byte[] tokenHash, string username);

    /// <summary>
    /// Returns the session when it was used within <paramref name="lifetime"/>, and records this
    /// use. An expired session is deleted and reported as missing.
    /// </summary>
    BrowserSession? FindActive(byte[] tokenHash, TimeSpan lifetime);

    void Delete(Guid id);

    void DeleteExpired(TimeSpan lifetime);

    LocalUserFingerprint? ReadLocalUserFingerprint();

    /// <summary>
    /// Ends every session and records which local user later sessions belong to; null when local
    /// sign-in is off. Both happen in one transaction.
    /// </summary>
    void ResetSessions(LocalUserFingerprint? fingerprint);
}
