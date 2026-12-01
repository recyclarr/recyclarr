using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Recyclarr.Server.Persistence;

/// <summary>
/// Recyclarr-owned data in the server database: instance identities (ADR-042), sync job records,
/// and browser sessions (ADR-040).
/// The job queue is not stored here; Quartz keeps it in memory, and these records are the only
/// durable job data (ADR-024).
/// </summary>
/// <remarks>
/// <para>
/// Data access through this context must stay provider-neutral (LINQ only, no raw SQL) so another
/// backend can be added later with its own migration set. Provider-specific setup belongs in
/// <see cref="ServerDatabase"/>.
/// </para>
/// <para>
/// Adding a second backend (e.g. PostgreSQL) is the trigger to move migrations out of this project.
/// EF Core keeps one migration set per provider, and a single context type with several sets
/// requires each set in its own assembly
/// (https://learn.microsoft.com/ef/core/managing-schemas/migrations/providers). At that point:
/// create one migrations project per provider (move the existing SQLite migrations and the
/// design-time factory into one), select the assembly with <c>MigrationsAssembly(...)</c> in
/// <see cref="ServerDatabase"/>, add a provider choice to <c>settings.yml</c>, and run the store
/// tests against each provider (Testcontainers for PostgreSQL). Layout reference:
/// https://learn.microsoft.com/ef/core/managing-schemas/migrations/projects
/// </para>
/// </remarks>
internal sealed class ServerDbContext(DbContextOptions<ServerDbContext> options)
    : DbContext(options)
{
    public const string MigrationsHistoryTable = "__ServerMigrationsHistory";

    public DbSet<InstanceRecord> Instances => Set<InstanceRecord>();
    public DbSet<ApiInstanceRecord> ApiInstances => Set<ApiInstanceRecord>();
    public DbSet<SyncJobRecord> SyncJobs => Set<SyncJobRecord>();
    public DbSet<SyncJobInstanceRecord> SyncJobInstances => Set<SyncJobInstanceRecord>();

    public DbSet<SyncJobRequestedInstanceRecord> SyncJobRequestedInstances =>
        Set<SyncJobRequestedInstanceRecord>();
    public DbSet<BrowserSessionRecord> BrowserSessions => Set<BrowserSessionRecord>();

    public DbSet<LocalUserFingerprintRecord> LocalUserFingerprints =>
        Set<LocalUserFingerprintRecord>();

    // Escalates warnings that indicate a query bug: nondeterministic row limits and cartesian
    // explosion from several collection includes.
    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
    {
        optionsBuilder.ConfigureWarnings(w =>
            w.Throw(
                CoreEventId.RowLimitingOperationWithoutOrderByWarning,
                CoreEventId.FirstWithoutOrderByAndFilterWarning,
                RelationalEventId.MultipleCollectionIncludeWarning
            )
        );
    }

    protected override void ConfigureConventions(ModelConfigurationBuilder builder)
    {
        // Readable rows that survive enum member reordering.
        builder.Properties<Enum>().HaveConversion<string>();

        // SQLite cannot compare or order DateTimeOffset values stored as text.
        builder.Properties<DateTimeOffset>().HaveConversion<DateTimeOffsetToBinaryConverter>();
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // Names compare ignoring case in the database too, so the unique index and name lookups
        // agree with how the rest of the server matches instance names.
        modelBuilder.Entity<InstanceRecord>().Property(x => x.Name).UseCollation("NOCASE");

        var job = modelBuilder.Entity<SyncJobRecord>();
        job.Navigation(x => x.Progress).AutoInclude();
        job.Navigation(x => x.RequestedInstances).AutoInclude();

        // Instance rows are never deleted (ADR-042); restricting the delete makes that explicit.
        modelBuilder
            .Entity<SyncJobInstanceRecord>()
            .HasOne(x => x.Instance)
            .WithMany()
            .OnDelete(DeleteBehavior.Restrict);
        modelBuilder.Entity<SyncJobInstanceRecord>().Navigation(x => x.Instance).AutoInclude();

        modelBuilder
            .Entity<ApiInstanceRecord>()
            .HasOne(x => x.Instance)
            .WithOne()
            .HasForeignKey<ApiInstanceRecord>(x => x.InstanceId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder
            .Entity<SyncJobRequestedInstanceRecord>()
            .HasOne(x => x.Instance)
            .WithMany()
            .OnDelete(DeleteBehavior.Restrict);
        modelBuilder
            .Entity<SyncJobRequestedInstanceRecord>()
            .Navigation(x => x.Instance)
            .AutoInclude();
    }
}
