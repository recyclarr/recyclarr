using Microsoft.EntityFrameworkCore;
using Recyclarr.Server.Instances;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Persistence;

/// <summary>
/// Instance identity rows and API instance settings in the server database (ADR-041, ADR-042).
/// </summary>
/// <remarks>
/// Registered as a single instance: one gate serializes every check for an existing name with the
/// change that depends on it, so parallel callers never add a name twice or rename onto a name
/// another caller just took.
/// <para>
/// A stored instance whose service this version does not know is left out and logged, so it never
/// stops startup. Ceiling: its row keeps the name, so creating an API instance with that name fails
/// until the row is deleted or the newer version returns. Give such rows a visible state if
/// downgrades become a supported path.
/// </para>
/// </remarks>
internal sealed class DatabaseInstanceStore(
    IDbContextFactory<ServerDbContext> dbFactory,
    ILogger log
) : IInstanceRegistry, IApiInstanceStore
{
    private readonly Lock _gate = new();

    public IReadOnlyDictionary<string, int> Ensure(IEnumerable<string> names)
    {
        var wanted = names.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        lock (_gate)
        {
            using var db = dbFactory.CreateDbContext();
            var ids = Lookup(db, wanted);
            var added = wanted
                .Where(x => !ids.ContainsKey(x))
                .Select(x => new InstanceRecord { Name = x })
                .ToList();

            if (added.Count == 0)
            {
                return ids;
            }

            db.Instances.AddRange(added);
            db.SaveChanges();
            foreach (var record in added)
            {
                ids[record.Name] = record.Id;
            }

            return ids;
        }
    }

    public IReadOnlyList<ApiInstance> GetAll()
    {
        using var db = dbFactory.CreateDbContext();
        var rows = db
            .ApiInstances.OrderBy(x => x.InstanceId)
            .Select(x => new
            {
                x.Instance!.Name,
                x.Service,
                x.BaseUrl,
                x.ApiKey,
                x.Enabled,
            })
            .ToList();

        var instances = new List<ApiInstance>(rows.Count);
        foreach (var row in rows)
        {
            // TryParse also accepts digits that name no member
            if (
                !Enum.TryParse<SupportedServices>(row.Service, out var service)
                || !Enum.IsDefined(service)
            )
            {
                log.Error(
                    "Instance {Name} is left out: its stored service {Service} is not supported "
                        + "by this version of Recyclarr",
                    row.Name,
                    row.Service
                );
                continue;
            }

            instances.Add(new ApiInstance(row.Name, service, row.BaseUrl, row.ApiKey, row.Enabled));
        }

        return instances;
    }

    public void Create(ApiInstance instance)
    {
        lock (_gate)
        {
            using var db = dbFactory.CreateDbContext();
            var identity = FindOrAdd(db, instance.Name);
            db.ApiInstances.Add(
                new ApiInstanceRecord
                {
                    Instance = identity,
                    Service = instance.Service.ToString(),
                    BaseUrl = instance.BaseUrl,
                    ApiKey = instance.ApiKey,
                    Enabled = instance.Enabled,
                }
            );
            db.SaveChanges();
        }
    }

    public void Update(string name, ApiInstance instance)
    {
        lock (_gate)
        {
            using var db = dbFactory.CreateDbContext();
            using var transaction = db.Database.BeginTransaction();
            var record = db.ApiInstances.Include(x => x.Instance)
                .FirstOrDefault(x => x.Instance!.Name == name)
                ?? throw new InvalidOperationException($"API instance {name} is not stored");

            var identity = record.Instance!;
            if (!identity.Name.Equals(instance.Name, StringComparison.OrdinalIgnoreCase))
            {
                AbsorbEarlierHistory(db, identity, instance.Name);
            }

            identity.Name = instance.Name;
            record.Service = instance.Service.ToString();
            record.BaseUrl = instance.BaseUrl;
            record.ApiKey = instance.ApiKey;
            record.Enabled = instance.Enabled;
            db.SaveChanges();
            transaction.Commit();
        }
    }

    public void Delete(string name)
    {
        lock (_gate)
        {
            using var db = dbFactory.CreateDbContext();
            db.ApiInstances.Where(x => x.Instance!.Name == name).ExecuteDelete();
        }
    }

    private static InstanceRecord FindOrAdd(ServerDbContext db, string name)
    {
        var identity = db.Instances.FirstOrDefault(x => x.Name == name);
        if (identity is not null)
        {
            return identity;
        }

        identity = new InstanceRecord { Name = name };
        db.Instances.Add(identity);
        return identity;
    }

    // A rename onto a name seen before takes over that name's history, the same as a returning
    // name takes back its row (ADR-042). The earlier row's records move to the renamed row, and
    // the earlier row is removed so the name stays unique.
    private static void AbsorbEarlierHistory(
        ServerDbContext db,
        InstanceRecord identity,
        string newName
    )
    {
        var earlier = db
            .Instances.Where(x => x.Name == newName && x.Id != identity.Id)
            .Select(x => (int?)x.Id)
            .FirstOrDefault();
        if (earlier is not { } earlierId)
        {
            return;
        }

        db.SyncJobInstances.Where(x => x.InstanceId == earlierId)
            .ExecuteUpdate(x => x.SetProperty(r => r.InstanceId, identity.Id));
        db.SyncJobRequestedInstances.Where(x => x.InstanceId == earlierId)
            .ExecuteUpdate(x => x.SetProperty(r => r.InstanceId, identity.Id));
        db.Instances.Where(x => x.Id == earlierId).ExecuteDelete();
    }

    // The NOCASE collation on Name makes Contains match names ignoring case.
    private static Dictionary<string, int> Lookup(ServerDbContext db, List<string> names) =>
        db
            .Instances.AsNoTracking()
            .Where(x => names.Contains(x.Name))
            .Select(x => new { x.Name, x.Id })
            .ToList()
            .ToDictionary(x => x.Name, x => x.Id, StringComparer.OrdinalIgnoreCase);
}
