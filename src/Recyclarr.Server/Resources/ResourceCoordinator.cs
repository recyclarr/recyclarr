using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Autofac;
using DotNext.Threading;
using Recyclarr.Config.Models;
using Recyclarr.Config.Parsing;
using Recyclarr.ResourceProviders.Infrastructure;
using Recyclarr.ResourceProviders.Storage;
using Recyclarr.Server.Api;
using Recyclarr.Server.Diagnostics;
using Recyclarr.Server.Features.Diagnostics.List;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Sync;

namespace Recyclarr.Server.Resources;

internal enum RefreshMode
{
    // Before the server reports ready; failures that leave no usable snapshot stop startup.
    Startup,

    // While the server runs; failures keep the current snapshot.
    Background,
}

/// <summary>
/// The single owner of resource provider data and the snapshot derived from it (ADR-031). Only a
/// refresh changes provider files, and only while it holds the write lock; readers hold a read
/// lease for their whole request or sync run, so files never change under them.
/// </summary>
/// <remarks>
/// A refresh never waits for readers: a waiting writer blocks new readers, which would stall guide
/// requests behind a long sync. When readers hold the lock, the refresh is skipped and the next
/// one retries. At startup no readers exist yet, so the lock is always free.
/// <para>
/// Each refresh first checks the configuration inputs (ADR-019): changed inputs resolve the
/// configuration again against the provider data in use. Then each provider update is checked on
/// its own (ADR-031): an update that makes a valid instance invalid is reverted, and updates from
/// other providers are kept. Instances are judged one at a time by <see cref="InstancePool"/>, so
/// no instance problem stops startup or blocks other instances.
/// </para>
/// <para>
/// Sync requests run the same configuration check through <see cref="LatestConfigurationAsync"/>
/// under a read lease, so it runs beside a sync in progress. Checks run one at a time under their
/// own gate, which is taken before the publish gate; a refresh holds the write lock, so no check
/// runs beside it.
/// </para>
/// </remarks>
internal sealed class ResourceCoordinator(
    ILogger log,
    ResourceSourceFactory sourceFactory,
    IResourceCacheCleanupService cleanup,
    ConfigInputs configInputs,
    ConfigFileNames fileNames,
    ApiInstanceCandidates apiInstances,
    IApiInstanceStore apiStore,
    ILifetimeScope scope,
    ServerDiagnostics diagnostics,
    TimeProvider time
) : IDisposable
{
    // Diagnostic sources this coordinator owns (ADR-035), one per condition it re-checks
    private const string ConfigSource = "configuration";
    private const string InstancesSource = "instances";
    private const string GuideUpdateSourcePrefix = "guide-update:";
    private const string ProviderUpdateSourcePrefix = "provider-update:";

    public static readonly TimeSpan Ttl = TimeSpan.FromHours(1);
    public static readonly TimeSpan FetchBackoff = TimeSpan.FromMinutes(5);

    private readonly AsyncReaderWriterLock _lock = new();

    // Serializes every change to the published configuration: refresh publishes and API instance
    // writes. Each holds it from reading the published configuration to replacing it, so neither
    // publishes over the other's change. Readers never take it; they read one snapshot reference.
    private readonly System.Threading.Lock _publishGate = new();

    // Serializes configuration checks, which read and replace the accepted inputs below.
    private readonly System.Threading.Lock _configCheckGate = new();

    private IReadOnlyList<IResourceSource>? _sources;
    private volatile ResourceSnapshot? _current;

    // The YAML definitions of the published snapshot, so an API write is judged against them
    // without parsing the files again.
    private ServerConfigLoad _yaml = new([], [], []);

    // Inputs of the last configuration resolve, plus the paths resolves recorded beyond discovery,
    // which the next check hashes too.
    private ConfigInputFingerprint? _acceptedInputs;
    private IReadOnlyCollection<string> _recordedInputs = [];

    // The instance and file diagnostics last published, so only new problems are logged.
    private HashSet<string> _loggedProblems = [];

    /// <summary>
    /// The published snapshot, for readers of configuration only. Guide data must be read through
    /// <see cref="AcquireReadAsync"/>, which keeps the files from changing.
    /// </summary>
    public ResourceSnapshot Current =>
        _current
        ?? throw new InvalidOperationException("Resources were read before startup loaded them");

    public void Dispose() => _lock.Dispose();

    public async Task<ResourceLease> AcquireReadAsync(CancellationToken ct)
    {
        await _lock.EnterReadLockAsync(ct);
        if (_current is null)
        {
            _lock.Release();
            throw new InvalidOperationException("Resources were read before startup loaded them");
        }

        return new ResourceLease(_lock, _current);
    }

    /// <summary>
    /// The published configuration after loading every configuration edit saved before the call
    /// (ADR-019), for sync requests. Unchanged inputs load nothing; an edit that fails its checks
    /// is handled as on a refresh, so the configuration returned keeps the last good instances.
    /// </summary>
    public async Task<ServerConfiguration> LatestConfigurationAsync(CancellationToken ct)
    {
        using var lease = await AcquireReadAsync(ct);
        var guide = lease.Snapshot.Guide;
        ResolveEditedConfiguration(() => guide);
        return Current.Configuration;
    }

    public async Task RefreshAsync(RefreshMode mode, CancellationToken ct)
    {
        if (!_lock.TryEnterWriteLock())
        {
            log.Debug("Resource refresh skipped: readers hold provider data");
            return;
        }

        try
        {
            await RefreshLockedAsync(mode, ct);
        }
        finally
        {
            _lock.Release();
        }
    }

    private async Task RefreshLockedAsync(RefreshMode mode, CancellationToken ct)
    {
        var sources = _sources ??= await PrepareSourcesAsync(ct);

        // Startup needs provider data before anything resolves. A provider with no data yet has
        // nothing earlier to compare an update against, so its first fetch is accepted.
        if (_current is null)
        {
            foreach (var source in sources.Where(x => x.Roots.Count == 0))
            {
                if (await UpdateIfDueAsync(source, mode, ct) is not null)
                {
                    await source.MarkGoodAsync(ct);
                }
            }
        }

        ResolveEditedConfiguration(() => GuideIndex.Build(sources));

        foreach (var source in sources)
        {
            await UpdateAndCheckAsync(source, sources, mode, ct);
        }
    }

    // Runs before any download, so the cleanup cannot delete a copy that waits to be applied.
    private async Task<IReadOnlyList<IResourceSource>> PrepareSourcesAsync(CancellationToken ct)
    {
        var sources = sourceFactory.CreateAll();
        foreach (var source in sources)
        {
            await source.RecoverAsync(ct);
        }

        cleanup.CleanupOrphans(sources.SelectMany(s => s.Roots));
        return sources;
    }

    // Discovery and hashes are taken before resolving, so an edit made during the resolve differs
    // from what is recorded here and is picked up by the next check. The guide is built only when
    // the configuration is resolved.
    private void ResolveEditedConfiguration(Func<GuideIndex> guide)
    {
        lock (_configCheckGate)
        {
            var discovered = configInputs.Discover();
            var inputs = configInputs.Capture(discovered.Concat(_recordedInputs));
            if (_current is not null && inputs.Equals(_acceptedInputs))
            {
                return;
            }

            var configEdited = _current is not null;
            var resolved = Resolve(guide());
            lock (_publishGate)
            {
                Publish(resolved, Merge(resolved));
            }

            _acceptedInputs = configInputs.Capture(discovered.Concat(_recordedInputs), inputs);
            if (configEdited)
            {
                log.Information("Configuration changed and was reloaded");
            }
        }
    }

    // An update that turns a valid instance into a rejected or left-out one is reverted, so the
    // instance keeps syncing with the data it last validated against (ADR-031).
    private async Task UpdateAndCheckAsync(
        IResourceSource source,
        IReadOnlyList<IResourceSource> sources,
        RefreshMode mode,
        CancellationToken ct
    )
    {
        if (await UpdateIfDueAsync(source, mode, ct) != SourceDownloadOutcome.Downloaded)
        {
            return;
        }

        var name = source.Config.Name;
        var resolved = Resolve(GuideIndex.Build(sources));
        List<InstanceState> broken;
        lock (_publishGate)
        {
            broken = Broken(Current.Configuration, Merge(resolved).Configuration);
        }

        if (broken.Count == 0)
        {
            await source.MarkGoodAsync(ct);
            lock (_publishGate)
            {
                Publish(resolved, Merge(resolved));
            }

            diagnostics.Clear(GuideUpdateSourcePrefix + name);
            return;
        }

        var errors = broken
            .SelectMany(x => x.Errors.Select(e => $"{x.Name}: {e.Message}"))
            .ToList();

        string effect;
        if (await source.RevertToGoodAsync(ct))
        {
            log.Warning(
                "Updated data from resource provider {Name} made instances invalid; reverted to "
                    + "the last data that validated",
                name
            );
            effect = "made instances invalid, so syncs use the last data that validated";
        }
        else
        {
            log.Error(
                "Updated data from resource provider {Name} made instances invalid and could not "
                    + "be reverted; syncs use the previous configuration",
                name
            );
            effect =
                "made instances invalid and could not be reverted, so syncs use the previous "
                + "configuration";
        }

        diagnostics.Replace(
            GuideUpdateSourcePrefix + name,
            [
                DiagnosticCodes.GuideUpdateRejected.Create(
                    name,
                    $"Updated data from resource provider {name} {effect}. Errors: "
                        + string.Join("; ", errors),
                    new ProviderErrorsDiagnosticData(name, errors)
                ),
            ]
        );
    }

    // Instances that were valid in the published configuration and are not in the merged one.
    private static List<InstanceState> Broken(
        ServerConfiguration published,
        ServerConfiguration merged
    ) =>
        [
            .. published
                .States.Where(x => x.Status == InstanceStatus.Valid)
                .Select(x =>
                    merged.Find(x.Name)
                    ?? x with
                    {
                        Status = InstanceStatus.LeftOut,
                        Errors =
                        [
                            InstanceError.Of(
                                ProblemCodes.InstanceRemoved,
                                "The instance is no longer defined"
                            ),
                        ],
                    }
                )
                .Where(x => x.Status != InstanceStatus.Valid),
        ];

    // Caller holds _publishGate. API instances are read here so the merge sees every write
    // published before it.
    private InstancePoolMerge Merge(ResolvedConfiguration resolved) =>
        InstancePool.Merge(
            _current?.Configuration ?? ServerConfiguration.Empty,
            [.. resolved.Load.Candidates, .. apiInstances.Load()],
            resolved.Load.FileFailures
        );

    // Caller holds _publishGate.
    private void Publish(ResolvedConfiguration resolved, InstancePoolMerge merge)
    {
        _current = new ResourceSnapshot(resolved.Guide, merge.Configuration);
        _yaml = resolved.Load;
        _recordedInputs = resolved.RecordedInputs;
        PublishDiagnostics(resolved.Load, merge);
    }

    /// <summary>
    /// Applies a change to the API instances when every instance still passes its checks with the
    /// change in place (ADR-041). <paramref name="change"/> maps the stored API instances to the
    /// ones after the write; <paramref name="written"/> names the instance the write creates or
    /// changes, or is null for a delete. The store is changed by <paramref name="commit"/> only
    /// when the result is accepted, and the new configuration is published at once.
    /// </summary>
    /// <remarks>
    /// Writes and refresh publishes run one at a time under the publish gate, so a write is judged
    /// against the configuration it replaces. A rejected write changes nothing.
    /// </remarks>
    public ApiInstanceWriteResult WriteApiInstances(
        Func<IReadOnlyList<ApiInstance>, IReadOnlyList<ApiInstance>> change,
        string? written,
        Action commit
    )
    {
        lock (_publishGate)
        {
            var published = Current;
            var stored = apiStore.GetAll();
            var changed = change(stored);
            var merge = InstancePool.Merge(
                published.Configuration,
                [.. _yaml.Candidates, .. changed.Select(apiInstances.ToCandidate)],
                _yaml.FileFailures
            );

            if (written is not null && Rejection(merge, written) is { } errors)
            {
                return new ApiInstanceWriteResult(errors);
            }

            var removed = stored
                .Select(x => x.Name)
                .Except(changed.Select(x => x.Name), StringComparer.OrdinalIgnoreCase)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
            var broken = Broken(published.Configuration, merge.Configuration)
                .Where(x => !removed.Contains(x.Name))
                .ToList();
            if (broken.Count > 0)
            {
                // Errors of other instances name no field of the written one
                return new ApiInstanceWriteResult([
                    .. broken.Select(x =>
                        InstanceError.Of(
                            ProblemCodes.InstanceWouldBreak,
                            $"{x.Name}: {string.Join("; ", x.Errors.Select(e => e.Message))}",
                            new BrokenInstanceProblemData(
                                x.Name,
                                [.. x.Errors.Select(e => e.ToProblem())]
                            )
                        )
                    ),
                ]);
            }

            commit();
            _current = published with { Configuration = merge.Configuration };
            PublishDiagnostics(_yaml, merge);
            return new ApiInstanceWriteResult([]);
        }
    }

    // Why the written instance's new definition is not the one syncs would use, or null when it is.
    private static IReadOnlyList<InstanceError>? Rejection(InstancePoolMerge merge, string written)
    {
        if (
            merge.Ignored.FirstOrDefault(x =>
                x.Definition.Source is ApiInstanceSource
                && x.Definition.Name.Equals(written, StringComparison.OrdinalIgnoreCase)
            ) is
            { } ignored
        )
        {
            return [ignored.Error];
        }

        var state = merge.Configuration.Find(written);
        return state is { Status: InstanceStatus.Valid, Source: ApiInstanceSource }
            ? null
            : state?.Errors
                ?? [InstanceError.Of(ProblemCodes.InvalidRequest, "The instance was not stored")];
    }

    // The configuration in use is now this one, so its deprecations and instance problems replace
    // the previous ones. Each problem is logged when it first appears.
    private void PublishDiagnostics(ServerConfigLoad load, InstancePoolMerge merge)
    {
        diagnostics.Replace(
            ConfigSource,
            load.Deprecations.Select(x =>
                DiagnosticCodes.ConfigPropertyDeprecated.Create(
                    $"{x.FileName}:{StableKey(x.Deprecation.Message)}",
                    x.FileName is null
                        ? x.Deprecation.Message
                        : $"{x.FileName}: {x.Deprecation.Message}",
                    new ConfigFileDiagnosticData(x.FileName),
                    x.Deprecation.Links.ToResponses()
                )
            )
        );

        var problems = InstanceProblems(load.FileFailures, merge).ToList();
        foreach (var problem in problems.Where(x => !_loggedProblems.Contains(x.Id + x.Message)))
        {
            log.Error("{Message}", problem.Links.AppendTo(problem.Message));
        }

        _loggedProblems = problems.Select(x => x.Id + x.Message).ToHashSet();
        diagnostics.Replace(InstancesSource, problems);
    }

    private IEnumerable<DiagnosticResponse> InstanceProblems(
        IReadOnlyList<ConfigFileFailure> fileFailures,
        InstancePoolMerge merge
    )
    {
        foreach (var failure in fileFailures)
        {
            var file = failure.File is null ? null : fileNames.Of(failure.File);
            yield return DiagnosticCodes.ConfigFileUnreadable.Create(
                file ?? "all",
                $"Config file {file ?? "set"} could not be read, so its instances keep their last "
                    + $"working settings: {failure.Message}",
                new ConfigFileErrorDiagnosticData(file, failure.Message),
                failure.Links.ToResponses()
            );
        }

        // Instances held back by an unreadable file are covered by that file's entry.
        var states = merge.Configuration.States.Where(x =>
            x.Status != InstanceStatus.Valid && !fileFailures.Any(f => f.Covers(x.Source))
        );
        foreach (var state in states)
        {
            var errors = string.Join("; ", state.Errors.Select(x => x.Message));
            var links = LinksOf(state.Errors);
            yield return state.Status == InstanceStatus.LeftOut
                ? DiagnosticCodes.InstanceLeftOut.Create(
                    state.Name,
                    $"Instance {state.Name} is left out of syncs until these errors are fixed: "
                        + errors,
                    InstanceData(state.Name, state.Source, state.Errors),
                    links
                )
                : DiagnosticCodes.InstanceChangeRejected.Create(
                    state.Name,
                    $"The latest change to instance {state.Name} was rejected, so syncs use its "
                        + $"previous settings until these errors are fixed: {errors}",
                    InstanceData(state.Name, state.Source, state.Errors),
                    links
                );
        }

        foreach (var ignored in merge.Ignored)
        {
            var definition = ignored.Definition;
            var where = fileNames.FileOf(definition.Source) ?? "the API";
            yield return DiagnosticCodes.InstanceChangeRejected.Create(
                $"{definition.Name}:{where}",
                $"The definition of instance {definition.Name} in {where} was ignored: "
                    + ignored.Error.Message,
                InstanceData(definition.Name, definition.Source, [ignored.Error]),
                LinksOf([ignored.Error])
            );
        }
    }

    // An instance diagnostic sums up several errors; each page appears once, in first-seen order.
    private static IReadOnlyList<DocumentationLinkResponse> LinksOf(
        IReadOnlyList<InstanceError> errors
    ) => errors.SelectMany(x => x.Links).Distinct().ToList().ToResponses();

    private InstanceDiagnosticData InstanceData(
        string name,
        InstanceSource source,
        IReadOnlyList<InstanceError> errors
    ) =>
        new(
            name,
            ConfigFileNames.SourceName(source),
            fileNames.FileOf(source),
            [.. errors.Select(x => x.ToProblem())]
        );

    // A short key that is the same for the same text, for diagnostics identified by a message
    private static string StableKey(string text) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..12];

    private async Task<SourceDownloadOutcome?> UpdateIfDueAsync(
        IResourceSource source,
        RefreshMode mode,
        CancellationToken ct
    )
    {
        if (source.Tracking is not { } tracking)
        {
            return null;
        }

        var now = time.GetUtcNow();
        var state = ProviderRefreshState.Read(tracking.StateFile);

        // Startup needs data, so a missing cache is fetched even during a backoff.
        var mustFetch = mode == RefreshMode.Startup && source.Roots.Count == 0;
        if (!mustFetch && !IsDue(state, tracking.Identity, now))
        {
            return null;
        }

        log.Information("Updating resource provider {Name}", source.Config.Name);
        var outcome = await DownloadAndApplyAsync(source, ct);
        var succeeded = outcome != SourceDownloadOutcome.Failed;
        Record(tracking, state, now, succeeded);
        if (mustFetch && !succeeded)
        {
            throw new InvalidOperationException(
                $"Resource provider {source.Config.Name} has no saved data and could not be "
                    + "downloaded"
            );
        }

        PublishUpdateResult(source, state, tracking, succeeded);
        return outcome;
    }

    private async Task<SourceDownloadOutcome> DownloadAndApplyAsync(
        IResourceSource source,
        CancellationToken ct
    )
    {
        var outcome = await source.DownloadAsync(ct);
        if (outcome == SourceDownloadOutcome.Downloaded)
        {
            try
            {
                await source.ApplyAsync(ct);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                log.Error(e, "Could not put new data of {Name} in use", source.Config.Name);
                outcome = SourceDownloadOutcome.Failed;
            }
        }

        if (outcome == SourceDownloadOutcome.Failed)
        {
            log.Warning("Resource provider {Name} could not be updated", source.Config.Name);
        }

        return outcome;
    }

    // Stale when never fetched, fetched for a different identity, or older than the TTL. A failed
    // fetch is not retried until the backoff passes, so an outage does not add a network timeout
    // to every refresh.
    private static bool IsDue(ProviderRefreshState? state, string identity, DateTimeOffset now)
    {
        if (state is null || state.SourceIdentity != identity)
        {
            return true;
        }

        if (!state.LastAttemptSucceeded && now - state.LastAttemptAt < FetchBackoff)
        {
            return false;
        }

        return state.LastSuccessAt is not { } success || now - success >= Ttl;
    }

    private static void Record(
        SourceTracking tracking,
        ProviderRefreshState? previous,
        DateTimeOffset now,
        bool succeeded
    )
    {
        var sameIdentity = previous?.SourceIdentity == tracking.Identity;
        new ProviderRefreshState
        {
            LastAttemptAt = now,
            LastAttemptSucceeded = succeeded,
            LastSuccessAt =
                succeeded ? now
                : sameIdentity ? previous?.LastSuccessAt
                : null,
            SourceIdentity = tracking.Identity,
        }.Write(tracking.StateFile);
    }

    private void PublishUpdateResult(
        IResourceSource source,
        ProviderRefreshState? previous,
        SourceTracking tracking,
        bool succeeded
    )
    {
        var diagnosticSource = $"{ProviderUpdateSourcePrefix}{source.Config.Name}";
        if (succeeded)
        {
            diagnostics.Clear(diagnosticSource);
            return;
        }

        var name = source.Config.Name;
        var lastSuccess =
            previous?.SourceIdentity == tracking.Identity ? previous.LastSuccessAt : null;
        var since = lastSuccess is { } at
            ? string.Create(CultureInfo.InvariantCulture, $" from {at:u}")
            : "";
        diagnostics.Replace(
            diagnosticSource,
            [
                DiagnosticCodes.ResourceProviderUpdateFailed.Create(
                    name,
                    $"Resource provider {name} could not be updated, so syncs use its cached "
                        + $"data{since}",
                    new ProviderUpdateDiagnosticData(name, lastSuccess)
                ),
            ]
        );
    }

    // Configuration is resolved in its own scope bound to the given guide data, so template
    // includes read that data and diagnostics from earlier loads are not repeated. The scope's
    // recorder holds the inputs this resolve read.
    private ResolvedConfiguration Resolve(GuideIndex guide)
    {
        using var resolveScope = scope.BeginLifetimeScope(c =>
            c.RegisterInstance(ResourceScope.For(guide))
        );

        var load = resolveScope.Resolve<ServerConfigLoader>().LoadServerConfiguration();
        var recorded = resolveScope.Resolve<ConfigInputRecorder>().Paths.ToList();
        return new ResolvedConfiguration(guide, load, recorded);
    }

    private sealed record ResolvedConfiguration(
        GuideIndex Guide,
        ServerConfigLoad Load,
        IReadOnlyCollection<string> RecordedInputs
    );
}
