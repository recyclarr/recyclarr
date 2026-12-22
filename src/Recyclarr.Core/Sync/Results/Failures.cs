namespace Recyclarr.Sync.Results;

/// <summary>
/// An expected operational failure that stops an instance without exposing presentation details.
/// </summary>
public abstract record OperationalFailure;

public sealed record ServiceUnavailableFailure : OperationalFailure;

public sealed record ServiceUnauthenticatedFailure : OperationalFailure;

public sealed record ServiceUnauthorizedFailure : OperationalFailure;

public sealed record ServiceRateLimitedFailure : OperationalFailure;

/// <summary>
/// The service answered with a redirect (3xx) that is not safe to follow, such as one to another
/// host. It usually means a wrong base URL or a reverse proxy sending API calls to a login page.
/// </summary>
public sealed record ServiceRedirectedFailure : OperationalFailure;

/// <summary>
/// The service rejected the request's hostname (the host part of <c>base_url</c>) before
/// authentication, because the hostname is not in the service's Allowed Hosts setting.
/// </summary>
public sealed record ServiceHostRejectedFailure : OperationalFailure;

/// <summary>
/// The connected service does not match the configuration or supported capabilities.
/// </summary>
public sealed record ServiceIncompatibleFailure : OperationalFailure;

/// <summary>
/// The instance stopped because its persisted synchronization state was unavailable.
/// </summary>
public sealed record SyncStateUnavailableFailure : OperationalFailure;

/// <summary>
/// An opaque reference to an unexpected failure recorded outside the result contract.
/// The result that owns the fault supplies its instance or run attribution.
/// </summary>
public sealed record SyncFault
{
    public SyncFault(string reference)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(reference);
        Reference = reference;
    }

    public string Reference { get; }
}
