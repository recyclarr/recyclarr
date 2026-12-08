using Microsoft.EntityFrameworkCore;

namespace Recyclarr.Server.Persistence;

/// <summary>
/// One Sonarr or Radarr instance name the server has seen, from either source (ADR-042). Records
/// that refer to an instance link to <see cref="Id"/>, so renaming an API instance changes only
/// this row.
/// </summary>
/// <remarks>
/// Rows are never deleted: a name that is loaded or created again takes back its row and the
/// history linked to it. <see cref="Name"/> is unique ignoring case, matching how instance names are
/// compared everywhere else.
/// </remarks>
[Index(nameof(Name), IsUnique = true)]
internal sealed class InstanceRecord
{
    public int Id { get; set; }
    public required string Name { get; set; }
}
