using Microsoft.EntityFrameworkCore;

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
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset LastUsedAt { get; set; }
}

/// <summary>
/// The single stored row that identifies the local user the existing sessions were issued for: a
/// salted PBKDF2 hash of the configured username and password. Startup compares it with the
/// current settings to decide whether the credentials changed, without storing the password.
/// </summary>
internal sealed class LocalUserFingerprintRecord
{
    public const int SingletonId = 1;

    public int Id { get; set; } = SingletonId;
    public required byte[] Salt { get; set; }
    public required byte[] Hash { get; set; }
}
