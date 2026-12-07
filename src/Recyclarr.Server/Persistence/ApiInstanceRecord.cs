using Microsoft.EntityFrameworkCore;
using Recyclarr.TrashGuide;

namespace Recyclarr.Server.Persistence;

/// <summary>
/// The stored settings of one API instance (ADR-041). The instance API key is stored in plain text,
/// the same exposure as YAML files; it never leaves the server in a response.
/// </summary>
[PrimaryKey(nameof(InstanceId))]
internal sealed class ApiInstanceRecord
{
    public int InstanceId { get; set; }
    public InstanceRecord? Instance { get; set; }

    /// <summary>
    /// The <see cref="SupportedServices"/> member name. Kept as text, not converted by EF, so a row
    /// naming a service this version lacks (written by a newer version before a downgrade) reads
    /// without throwing; <see cref="DatabaseInstanceStore"/> decides what to do with it.
    /// </summary>
    public required string Service { get; set; }
    public required string BaseUrl { get; set; }
    public required string ApiKey { get; set; }
    public bool Enabled { get; set; }
}
