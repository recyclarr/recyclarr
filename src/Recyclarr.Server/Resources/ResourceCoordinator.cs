using System.Collections.Concurrent;
using System.Diagnostics.CodeAnalysis;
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

/// <summary>
/// The single owner of resource provider data and the snapshot derived from it (ADR-031). Provider
/// files change only while this class holds the write lock; readers hold a read lease for their
/// whole request or sync run, so files never change under them.
/// </summary>
/// <remarks>
/// Downloads hold no lock, so a slow or stalled one never delays a request or sync. Only putting
/// new data in use takes the write lock, and never by waiting for it: a waiting writer blocks new
/// readers, which would stall guide requests behind a long sync. When readers hold the lock, the
/// downloaded data is kept and applied later.
/// <para>
/// Each provider update is checked on its own (ADR-031): an update that makes a valid instance
/// invalid is reverted, and updates from other providers are kept. Instances are judged one at a
/// time by <see cref="InstancePool"/>, so no instance problem stops startup or blocks other
/// instances.
/// </para>
/// <para>
/// Configuration checks (ADR-019) resolve edited configuration against the provider data in use.
/// They run under a read lease, beside a sync or download in progress, and one at a time under
/// their own gate, which is taken before the publish gate.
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

    /// <summary>How long one round of downloads may take in total.</summary>
    public static readonly TimeSpan DownloadLimit = TimeSpan.FromMinutes(5);

    /// <summary>
    /// How long a starting server waits for updates before it uses the saved data.
    /// </summary>
    public static readonly TimeSpan SavedDataWait = TimeSpan.FromSeconds(15);

    private readonly AsyncReaderWriterLock _lock = new();

    // Serializes every change to the published configuration: refresh publishes and API instance
    // writes. Each holds it from reading the published configuration to replacing it, so neither
    // publishes over the other's change. Readers never take it; they read one snapshot reference.
    private readonly System.Threading.Lock _publishGate = new();

    // Serializes configuration checks, which read and replace the accepted inputs below.
    private readonly System.Threading.Lock _configCheckGate = new();

    // Set once by the first load, while its time limit may already read it.
    private volatile IReadOnlyList<IResourceSource> _sources = [];

    // Providers whose new data is not in use yet. Guarded by its gate together with the update
    // diagnostics, so an update that ends is never reported as delayed afterwards.
    private readonly HashSet<IResourceSource> _updating = [];
    private readonly System.Threading.Lock _updatingGate = new();

    // Finished downloads that wait for the write lock, with the time each one finished. The update
    // round adds them; whoever holds the write lock removes and applies them.
    private readonly ConcurrentDictionary<IResourceSource, DateTimeOffset> _downloads = [];

    private volatile ResourceSnapshot? _current;

    // Why readers get nothing yet; null once the data is ready. Replaced as one reference, so
    // readers see each status change whole.
    private volatile NotReady? _notReady = new(ProviderDataStatus.Loading, []);

    // Makes each status change one step with the check for a published snapshot, because the time
    // limit and the load that may still finish run on different threads.
    private readonly System.Threading.Lock _statusGate = new();

    private readonly TaskCompletionSource _loaded = new(
        TaskCreationOptions.RunContinuationsAsynchronously
    );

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
    public ResourceSnapshot Current
    {
        get
        {
            _notReady?.Throw();
            return Published;
        }
    }

    // The snapshot this class works on, which exists before readers may use it.
    private ResourceSnapshot Published =>
        _current ?? throw new InvalidOperationException("No configuration was resolved yet");

    /// <summary>
    /// Every member that returns provider data or configuration throws
    /// <see cref="ProviderDataNotReadyException"/> unless this is
    /// <see cref="ProviderDataStatus.Ready"/>.
    /// </summary>
    public ProviderDataStatus Status => _notReady?.Status ?? ProviderDataStatus.Ready;

    /// <summary>
    /// Waits until the status is no longer <see cref="ProviderDataStatus.Loading"/>.
    /// </summary>
    public Task WaitUntilLoadedAsync(CancellationToken ct) => _loaded.Task.WaitAsync(ct);

    private void EndLoading()
    {
        lock (_statusGate)
        {
            if (_current is null)
            {
                _notReady = Unavailable();
                log.Error(
                    "Requests and syncs that need provider data are refused: {Reason}",
                    ProviderDataNotReadyException.Describe(_notReady.Status, _notReady.Missing)
                );
            }
            else
            {
                ReportDelayedUpdates();
                _notReady = null;
                log.Information("Provider data is ready");
            }
        }

        _loaded.TrySetResult();
    }

    // Follows new data that arrived after loading ended. While the first load still runs, that load
    // decides when readers may have its data.
    private void UpdateUnavailable()
    {
        lock (_statusGate)
        {
            if (Status != ProviderDataStatus.Unavailable)
            {
                return;
            }

            if (_current is null)
            {
                _notReady = Unavailable();
                return;
            }

            _notReady = null;
            log.Information("Provider data is ready");
        }
    }

    // A finished download that is not in use yet is not missing.
    private NotReady Unavailable() =>
        new(
            ProviderDataStatus.Unavailable,
            [.. WithoutData().Where(x => !_downloads.ContainsKey(x)).Select(x => x.Config.Name)]
        );

    public void Dispose() => _lock.Dispose();

    public async Task<ResourceLease> AcquireReadAsync(CancellationToken ct)
    {
        // Checked before entering, so refused readers never keep the first data from being applied.
        // Data that is ready stays ready.
        _notReady?.Throw();
        await _lock.EnterReadLockAsync(ct);
        return new ResourceLease(_lock, Published);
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

    /// <summary>
    /// Loads provider data and configuration for the first time, and updates the saved data. The
    /// status leaves <see cref="ProviderDataStatus.Loading"/> when that is done or when its time
    /// limit passes, whichever is first; the returned task ends only when the work does.
    /// </summary>
    /// <remarks>
    /// Usable saved data is put in use after <see cref="SavedDataWait"/> even if its update is
    /// still downloading. Without it, the limit is <see cref="DownloadLimit"/>. Data saved from
    /// another URL or branch than the configured one also waits that long, so a restart after such
    /// a change does not sync the old source's data.
    /// <para>
    /// The work has its own thread and the limits do not depend on it, because a read from a folder
    /// that stopped responding blocks its thread and cannot be cancelled. If such a read finishes
    /// later, the data still becomes ready.
    /// </para>
    /// </remarks>
    public async Task LoadAsync(CancellationToken ct)
    {
        using var limits = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var savedDataWait = Task.Delay(SavedDataWait, time, limits.Token);
        var longestWait = Task.Delay(DownloadLimit, time, limits.Token);

        var savedDataUsable = new TaskCompletionSource(
            TaskCreationOptions.RunContinuationsAsynchronously
        );
        var load = Task.Run(() => LoadAndUpdateAsync(savedDataUsable, ct), ct);

        await Task.WhenAny(load, Task.WhenAll(savedDataWait, savedDataUsable.Task), longestWait);
        if (!ct.IsCancellationRequested)
        {
            EndLoading();
        }

        await limits.CancelAsync();
        await load;
    }

    private async Task LoadAndUpdateAsync(
        TaskCompletionSource savedDataUsable,
        CancellationToken ct
    )
    {
        _sources = await PrepareSourcesAsync(ct);

        // Missing data is downloaded even when an attempt failed recently, since nothing works
        // without it. All downloads start together and share one time limit.
        var missing = WithoutData();
        var due = _sources.Except(missing).Where(IsDue).ToLookup(HasDataOfConfiguredSource);
        var first = DownloadAsync(missing, ct);
        var changed = DownloadAsync(due[false], ct);
        var updates = DownloadAsync(due[true], ct);
        try
        {
            await first;
            await TryApplyDownloadsAsync(ct);
            await changed;
        }
        finally
        {
            // Also after a failure, so that it is reported without waiting for slow updates.
            savedDataUsable.TrySetResult();
            await Task.WhenAll(first, changed, updates);
        }

        await TryApplyDownloadsAsync(ct);
    }

    private List<IResourceSource> WithoutData() =>
        [.. _sources.Where(x => x.Tracking is not null && x.Roots.Count == 0)];

    private static bool HasDataOfConfiguredSource(IResourceSource source) =>
        source.Tracking is { } tracking && LastSuccess(tracking) is not null;

    /// <summary>
    /// Loads changes that need no download: edited configuration, and downloads that waited for
    /// readers. May run while <see cref="UpdateProvidersAsync"/> or <see cref="LoadAsync"/> is
    /// still downloading. Does nothing until the data is ready.
    /// </summary>
    public async Task LoadChangesAsync(CancellationToken ct)
    {
        if (Status != ProviderDataStatus.Ready)
        {
            return;
        }

        if (!_downloads.IsEmpty && await TryApplyDownloadsAsync(ct))
        {
            return;
        }

        using var lease = await AcquireReadAsync(ct);
        ResolveEditedConfiguration(() => GuideIndex.Build(_sources));
    }

    /// <summary>
    /// Downloads every provider that is due, then puts the new data in use unless readers hold the
    /// old data. In that case, a later <see cref="LoadChangesAsync"/> does it. Also makes
    /// unavailable data ready once nothing is missing. Callers run one call at a time, after
    /// <see cref="LoadAsync"/> ended.
    /// </summary>
    public async Task UpdateProvidersAsync(CancellationToken ct)
    {
        // Empty only when the first load failed before it had them.
        if (_sources.Count == 0)
        {
            _sources = await PrepareSourcesAsync(ct);
        }

        await DownloadAsync(_sources.Where(IsDue), ct);
        await TryApplyDownloadsAsync(ct);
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

    // Returns false without waiting when readers hold the data.
    private async Task<bool> TryApplyDownloadsAsync(CancellationToken ct)
    {
        if (_downloads.IsEmpty && _current is not null)
        {
            return true;
        }

        if (!_lock.TryEnterWriteLock())
        {
            log.Debug("New provider data waits: readers hold the data in use");
            return false;
        }

        try
        {
            // Configuration can use templates, so every provider needs data before anything
            // resolves. Updates of saved data stay out until then, to be judged against it.
            if (_current is null)
            {
                await ApplyDownloadsAsync(WithoutData(), ct);
                if (WithoutData().Count > 0)
                {
                    UpdateUnavailable();
                    return true;
                }
            }

            // An edit is judged on its own first, so its errors are not blamed on new data.
            ResolveEditedConfiguration(() => GuideIndex.Build(_sources));
            await ApplyDownloadsAsync(_sources, ct);
            UpdateUnavailable();
            return true;
        }
        finally
        {
            _lock.Release();
        }
    }

    private async Task ApplyDownloadsAsync(
        IEnumerable<IResourceSource> sources,
        CancellationToken ct
    )
    {
        foreach (var source in sources)
        {
            if (_downloads.TryRemove(source, out var downloadedAt))
            {
                await ApplyAsync(source, downloadedAt, ct);
            }
        }
    }

    private async Task ApplyAsync(
        IResourceSource source,
        DateTimeOffset downloadedAt,
        CancellationToken ct
    )
    {
        try
        {
            await source.ApplyAsync(ct);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            log.Error(e, "Could not put new data of {Name} in use", source.Config.Name);
            RecordAttempt(source, time.GetUtcNow(), succeeded: false);
            return;
        }

        RecordAttempt(source, downloadedAt, succeeded: true);

        // The first data of a provider has nothing earlier to be compared against.
        if (_current is null)
        {
            await source.MarkGoodAsync(ct);
            return;
        }

        await CheckAppliedAsync(source, ct);
    }

    // An update that turns a valid instance into a rejected or left-out one is reverted, so the
    // instance keeps syncing with the data it last validated against (ADR-031).
    private async Task CheckAppliedAsync(IResourceSource source, CancellationToken ct)
    {
        var name = source.Config.Name;
        var resolved = Resolve(GuideIndex.Build(_sources));
        List<InstanceState> broken;
        lock (_publishGate)
        {
            broken = Broken(Published.Configuration, Merge(resolved).Configuration);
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

    // Providers download side by side, so one that stalls does not use up the time of the others.
    private async Task DownloadAsync(IEnumerable<IResourceSource> sources, CancellationToken ct)
    {
        using var limit = new CancellationTokenSource(DownloadLimit, time);
        using var round = CancellationTokenSource.CreateLinkedTokenSource(ct, limit.Token);
        var limited = round.Token;
        await Task.WhenAll(sources.Select(x => DownloadAsync(x, limited, ct)));
    }

    // Reaching the time limit is a failed update; a shutdown is a cancellation.
    private async Task DownloadAsync(
        IResourceSource source,
        CancellationToken limited,
        CancellationToken shutdown
    )
    {
        var name = source.Config.Name;
        log.Information("Updating resource provider {Name}", name);
        lock (_updatingGate)
        {
            _updating.Add(source);
        }

        SourceDownloadOutcome outcome;
        try
        {
            outcome = await source.DownloadAsync(limited);
        }
        catch (OperationCanceledException) when (!shutdown.IsCancellationRequested)
        {
            log.Warning("Download of {Name} did not finish within {Limit}", name, DownloadLimit);
            outcome = SourceDownloadOutcome.Failed;
        }

        // Taken after the download, so a failure that used the whole limit still backs off.
        var finishedAt = time.GetUtcNow();
        if (outcome == SourceDownloadOutcome.Downloaded)
        {
            _downloads[source] = finishedAt;
            return;
        }

        RecordAttempt(source, finishedAt, outcome == SourceDownloadOutcome.Unchanged);
    }

    // Stale when never fetched, fetched for a different identity, or older than the TTL. A failed
    // fetch is not retried until the backoff passes, so an outage does not add a network timeout
    // to every refresh.
    private bool IsDue(IResourceSource source)
    {
        if (source.Tracking is not { } tracking || _downloads.ContainsKey(source))
        {
            return false;
        }

        var state = ProviderRefreshState.Read(tracking.StateFile);
        if (state is null || state.SourceIdentity != tracking.Identity)
        {
            return true;
        }

        var now = time.GetUtcNow();
        if (!state.LastAttemptSucceeded && now - state.LastAttemptAt < FetchBackoff)
        {
            return false;
        }

        return state.LastSuccessAt is not { } success || now - success >= Ttl;
    }

    private void RecordAttempt(IResourceSource source, DateTimeOffset at, bool succeeded)
    {
        if (source.Tracking is not { } tracking)
        {
            return;
        }

        var lastSuccess = LastSuccess(tracking);
        new ProviderRefreshState
        {
            LastAttemptAt = at,
            LastAttemptSucceeded = succeeded,
            LastSuccessAt = succeeded ? at : lastSuccess,
            SourceIdentity = tracking.Identity,
        }.Write(tracking.StateFile);

        var name = source.Config.Name;
        lock (_updatingGate)
        {
            _updating.Remove(source);
            if (succeeded)
            {
                diagnostics.Clear(ProviderUpdateSourcePrefix + name);
                return;
            }

            log.Warning("Resource provider {Name} could not be updated", name);
            diagnostics.Replace(
                ProviderUpdateSourcePrefix + name,
                [
                    DiagnosticCodes.ResourceProviderUpdateFailed.Create(
                        name,
                        source.Roots.Count == 0
                            ? $"Resource provider {name} could not be downloaded and has no cached "
                                + "data, so nothing syncs until a later attempt succeeds"
                            : $"Resource provider {name} could not be updated, so syncs use its "
                                + $"cached data{From(lastSuccess)}",
                        new ProviderUpdateDiagnosticData(name, lastSuccess)
                    ),
                ]
            );
        }
    }

    // Startup stops waiting for these updates. Each entry lasts until its update ends.
    private void ReportDelayedUpdates()
    {
        lock (_updatingGate)
        {
            foreach (var source in _updating)
            {
                if (source.Tracking is not { } tracking)
                {
                    continue;
                }

                var name = source.Config.Name;
                var lastSuccess = LastSuccess(tracking);
                log.Warning(
                    "The update of resource provider {Name} is slow; using saved data",
                    name
                );
                diagnostics.Replace(
                    ProviderUpdateSourcePrefix + name,
                    [
                        DiagnosticCodes.ResourceProviderUpdateDelayed.Create(
                            name,
                            $"The update of resource provider {name} is taking long, so syncs use "
                                + $"its cached data{From(lastSuccess)} until it finishes",
                            new ProviderUpdateDiagnosticData(name, lastSuccess)
                        ),
                    ]
                );
            }
        }
    }

    // Null when the provider was never downloaded from its configured URL and references.
    private static DateTimeOffset? LastSuccess(SourceTracking tracking) =>
        ProviderRefreshState.Read(tracking.StateFile) is { } state
        && state.SourceIdentity == tracking.Identity
            ? state.LastSuccessAt
            : null;

    private static string From(DateTimeOffset? savedAt) =>
        savedAt is null ? "" : string.Create(CultureInfo.InvariantCulture, $" from {savedAt:u}");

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

    private sealed record NotReady(ProviderDataStatus Status, IReadOnlyList<string> Missing)
    {
        // A new exception per reader, since a thrown one collects that reader's stack.
        [DoesNotReturn]
        public void Throw() => throw new ProviderDataNotReadyException(Status, Missing);
    }

    private sealed record ResolvedConfiguration(
        GuideIndex Guide,
        ServerConfigLoad Load,
        IReadOnlyCollection<string> RecordedInputs
    );
}
