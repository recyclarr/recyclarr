namespace Recyclarr.Server.Api.Auth;

/// <summary>
/// The sign-in modes that create browser sessions (ADR-040). Each session belongs to the mode that
/// created it, and ends when that mode's configured identity changes. No-auth mode creates no
/// sessions, so it has no member here.
/// </summary>
internal enum SignInMode
{
    Local,
    Oidc,
}

/// <summary>
/// A signed-in browser (ADR-040).
/// </summary>
internal sealed record BrowserSession(Guid Id, string Username);

/// <summary>
/// A salted, slow hash of the identity one sign-in mode's sessions were issued for; see
/// <see cref="SignInIdentityCheck"/>.
/// </summary>
internal sealed record SignInFingerprint(byte[] Salt, byte[] Hash);

/// <summary>
/// Stored browser sessions, addressed by the SHA-256 hash of their token. Callers hash the token;
/// the store never sees it.
/// </summary>
internal interface IBrowserSessionStore
{
    void Create(byte[] tokenHash, string username, SignInMode mode);

    /// <summary>
    /// Returns the session when it was used within <paramref name="lifetime"/>, and records this
    /// use. An expired session is deleted and reported as missing.
    /// </summary>
    BrowserSession? FindActive(byte[] tokenHash, TimeSpan lifetime);

    void Delete(Guid id);

    void DeleteExpired(TimeSpan lifetime);

    SignInFingerprint? ReadFingerprint(SignInMode mode);

    /// <summary>
    /// Ends every session of <paramref name="mode"/> and records which identity its later sessions
    /// belong to; null when the mode is off. Both happen in one transaction.
    /// </summary>
    void ResetSessions(SignInMode mode, SignInFingerprint? fingerprint);
}
