using Microsoft.EntityFrameworkCore;
using Recyclarr.Server.Api.Auth;

namespace Recyclarr.Server.Persistence;

internal sealed class DatabaseBrowserSessionStore(
    IDbContextFactory<ServerDbContext> dbFactory,
    TimeProvider time
) : IBrowserSessionStore
{
    // Every authenticated request looks up its session; writing the last use on each one would
    // turn reads into writes. A lifetime is at least one day, so a minute of drift is harmless.
    private static readonly TimeSpan LastUseResolution = TimeSpan.FromMinutes(1);

    public void Create(byte[] tokenHash, string username, SignInMode mode)
    {
        using var db = dbFactory.CreateDbContext();
        var now = time.GetUtcNow();
        db.BrowserSessions.Add(
            new BrowserSessionRecord
            {
                Id = Guid.CreateVersion7(now),
                TokenHash = tokenHash,
                Username = username,
                Mode = mode,
                CreatedAt = now,
                LastUsedAt = now,
            }
        );
        db.SaveChanges();
    }

    public BrowserSession? FindActive(byte[] tokenHash, TimeSpan lifetime)
    {
        using var db = dbFactory.CreateDbContext();
        var record = db
            .BrowserSessions.AsNoTracking()
            .SingleOrDefault(x => x.TokenHash == tokenHash);
        if (record is null)
        {
            return null;
        }

        // Set-based writes: a parallel request or a sign-out may already have changed or deleted
        // the row, and a tracked SaveChanges would throw when no row matches.
        var sessionRow = db.BrowserSessions.Where(x => x.Id == record.Id);
        var now = time.GetUtcNow();
        var idle = now - record.LastUsedAt;
        if (idle >= lifetime)
        {
            sessionRow.ExecuteDelete();
            return null;
        }

        if (idle >= LastUseResolution)
        {
            sessionRow.ExecuteUpdate(s => s.SetProperty(x => x.LastUsedAt, now));
        }

        return new BrowserSession(record.Id, record.Username);
    }

    public void Delete(Guid id)
    {
        using var db = dbFactory.CreateDbContext();
        db.BrowserSessions.Where(x => x.Id == id).ExecuteDelete();
    }

    public void DeleteExpired(TimeSpan lifetime)
    {
        using var db = dbFactory.CreateDbContext();
        var now = time.GetUtcNow();

        // Filtered here, not in SQL: a lifetime of millions of days has no cutoff date to compare.
        var expired = db
            .BrowserSessions.AsEnumerable()
            .Where(x => now - x.LastUsedAt >= lifetime)
            .ToList();
        db.BrowserSessions.RemoveRange(expired);
        db.SaveChanges();
    }

    public SignInFingerprint? ReadFingerprint(SignInMode mode)
    {
        using var db = dbFactory.CreateDbContext();
        return db
            .SignInFingerprints.AsNoTracking()
            .Where(x => x.Mode == mode)
            .Select(x => new SignInFingerprint(x.Salt, x.Hash))
            .SingleOrDefault();
    }

    public void ResetSessions(SignInMode mode, SignInFingerprint? fingerprint)
    {
        using var db = dbFactory.CreateDbContext();
        using var transaction = db.Database.BeginTransaction();
        db.BrowserSessions.Where(x => x.Mode == mode).ExecuteDelete();
        db.SignInFingerprints.Where(x => x.Mode == mode).ExecuteDelete();
        if (fingerprint is not null)
        {
            db.SignInFingerprints.Add(
                new SignInFingerprintRecord
                {
                    Mode = mode,
                    Salt = fingerprint.Salt,
                    Hash = fingerprint.Hash,
                }
            );
            db.SaveChanges();
        }

        transaction.Commit();
    }
}
