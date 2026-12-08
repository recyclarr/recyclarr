using Microsoft.EntityFrameworkCore;
using Recyclarr.Server.Api.Auth;

namespace Recyclarr.Server.Persistence;

/// <summary>
/// Stored row for one browser session (ADR-040). Holds the SHA-256 hash of the session token, never
/// the token itself, so a copy of the database cannot be replayed as a cookie.
/// </summary>
[Index(nameof(TokenHash), IsUnique = true)]
internal sealed class BrowserSessionRecord
{
    public Guid Id { get; set; }
    public required byte[] TokenHash { get; set; }
    public required string Username { get; set; }
    public SignInMode Mode { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset LastUsedAt { get; set; }
}

/// <summary>
/// Identifies the configured identity that one sign-in mode's sessions were issued for: a salted
/// PBKDF2 hash of that identity, never the identity itself. Startup compares it with the current
/// settings to decide whether the mode's sessions must end.
/// </summary>
[PrimaryKey(nameof(Mode))]
internal sealed class SignInFingerprintRecord
{
    public SignInMode Mode { get; set; }
    public required byte[] Salt { get; set; }
    public required byte[] Hash { get; set; }
}
