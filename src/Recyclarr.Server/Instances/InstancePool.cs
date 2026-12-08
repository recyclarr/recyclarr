using Recyclarr.Config.Models;
using Recyclarr.Server.Api;
using Recyclarr.Server.Sync;

namespace Recyclarr.Server.Instances;

/// <summary>A definition that lost its name to another definition of the same name.</summary>
internal sealed record IgnoredDefinition(InstanceCandidate Definition, InstanceError Error);

internal sealed record InstancePoolMerge(
    ServerConfiguration Configuration,
    IReadOnlyList<IgnoredDefinition> Ignored
);

/// <summary>
/// Judges each instance on its own when a resolve or an API write produces new definitions
/// (ADR-019). The result depends only on the published configuration and the new definitions, not
/// on how edits were grouped.
/// </summary>
/// <remarks>
/// An instance's last good version is its active version in the published configuration. A
/// definition is an incumbent of a name or base URL when its published version already held it;
/// in a clash, incumbents keep running and the others are rejected. The published configuration
/// never contains a clash, so at most one member of a clash is an incumbent, and with no published
/// configuration (startup) every member of a clash is left out.
/// </remarks>
internal static class InstancePool
{
    public static InstancePoolMerge Merge(
        ServerConfiguration published,
        IReadOnlyList<InstanceCandidate> candidates,
        IReadOnlyList<ConfigFileFailure> fileFailures
    )
    {
        var previous = published.States.ToDictionary(x => x.Name, StringComparer.OrdinalIgnoreCase);
        var states = new Dictionary<string, InstanceState>(StringComparer.OrdinalIgnoreCase);
        var order = new List<string>();
        var ignored = new List<IgnoredDefinition>();

        void Set(InstanceState state)
        {
            if (!states.ContainsKey(state.Name))
            {
                order.Add(state.Name);
            }

            states[state.Name] = state;
        }

        HoldUnreadable(published, fileFailures, Set);

        foreach (var group in candidates.GroupBy(x => x.Name, StringComparer.OrdinalIgnoreCase))
        {
            var definitions = group.ToList();
            if (states.TryGetValue(group.Key, out var held))
            {
                ignored.AddRange(
                    definitions.Select(x => new IgnoredDefinition(
                        x,
                        NameTaken(
                            held.Name,
                            $"{held.Name} is already defined in a file that could not be read"
                        )
                    ))
                );
                continue;
            }

            var lastGood = previous.GetValueOrDefault(group.Key)?.Active;
            var chosen = definitions[0];
            if (definitions.Count > 1)
            {
                var incumbent = definitions.Find(x => x.Source == lastGood?.Source);
                if (incumbent is null)
                {
                    // A name has one state, so the first definition carries the clash and the
                    // others are reported as ignored; otherwise they would vanish without a trace.
                    var duplicate = InstanceError.Of(
                        ProblemCodes.DuplicateInstanceName,
                        $"{chosen.Name} is defined more than once",
                        InstanceField.Name
                    );
                    Set(Reject(chosen, lastGood, [duplicate]));
                    ignored.AddRange(
                        definitions.Skip(1).Select(x => new IgnoredDefinition(x, duplicate))
                    );
                    continue;
                }

                ignored.AddRange(
                    definitions
                        .Where(x => x != incumbent)
                        .Select(x => new IgnoredDefinition(
                            x,
                            NameTaken(
                                incumbent.Name,
                                $"{incumbent.Name} is already defined elsewhere"
                            )
                        ))
                );
                chosen = incumbent;
            }

            Set(
                chosen.Configuration is { } config
                    ? new InstanceState(
                        chosen.Name,
                        chosen.Service,
                        chosen.Source,
                        chosen.BaseUrl,
                        chosen.Enabled,
                        InstanceStatus.Valid,
                        config,
                        []
                    )
                    : Reject(chosen, lastGood, chosen.Errors)
            );
        }

        ResolveBaseUrlClashes(previous, states);
        return new InstancePoolMerge(
            new ServerConfiguration([.. order.Select(x => states[x])]),
            ignored
        );
    }

    // Instances whose latest definition is in a file that could not be read keep their state, so
    // a half-saved file never removes them.
    private static void HoldUnreadable(
        ServerConfiguration published,
        IReadOnlyList<ConfigFileFailure> fileFailures,
        Action<InstanceState> set
    )
    {
        foreach (var state in published.States)
        {
            var failure = fileFailures.FirstOrDefault(x => x.Covers(state.Source));
            if (failure is null)
            {
                continue;
            }

            set(
                state with
                {
                    Status = state.Active is null
                        ? InstanceStatus.LeftOut
                        : InstanceStatus.ChangeRejected,
                    Errors =
                    [
                        InstanceError.Of(
                            ProblemCodes.ConfigFileUnreadable,
                            $"Its file could not be read: {failure.Message}"
                        ),
                    ],
                }
            );
        }
    }

    // Repeats until no two active versions share a base URL. Each pass moves only losers down
    // (valid to last good, last good to left out), and the published versions never clash, so
    // the loop ends.
    private static void ResolveBaseUrlClashes(
        Dictionary<string, InstanceState> previous,
        Dictionary<string, InstanceState> states
    )
    {
        while (true)
        {
            var clashes = states
                .Values.Where(x => x.Active is not null)
                .GroupBy(x => BaseUrlKey.Of(x.Active!.BaseUrl))
                .Where(x => x.Count() > 1)
                .ToList();

            if (clashes.Count == 0)
            {
                return;
            }

            foreach (var clash in clashes)
            {
                var members = clash.ToList();
                bool IsIncumbent(InstanceState state) =>
                    previous.GetValueOrDefault(state.Name)?.Active is { } published
                    && BaseUrlKey.Of(published.BaseUrl) == clash.Key;

                var losers = members.Any(IsIncumbent)
                    ? members.Where(x => !IsIncumbent(x))
                    : members;

                foreach (var loser in losers)
                {
                    var others = members.Where(x => x != loser).Select(x => x.Name).ToList();
                    var error = InstanceError.Of(
                        ProblemCodes.BaseUrlShared,
                        $"Shares its base URL with {string.Join(", ", others)}",
                        new InstancesProblemData(others),
                        InstanceField.BaseUrl
                    );
                    states[loser.Name] = Demote(
                        loser,
                        previous.GetValueOrDefault(loser.Name),
                        error
                    );
                }
            }
        }
    }

    private static InstanceError NameTaken(string holder, string message) =>
        InstanceError.Of(
            ProblemCodes.InstanceNameTaken,
            message,
            new InstanceProblemData(holder),
            InstanceField.Name
        );

    private static InstanceState Demote(
        InstanceState state,
        InstanceState? published,
        InstanceError error
    )
    {
        if (state.Status == InstanceStatus.Valid && published?.Active is { } lastGood)
        {
            return state with
            {
                Status = InstanceStatus.ChangeRejected,
                Active = lastGood,
                Errors = [error],
            };
        }

        return state with
        {
            Status = InstanceStatus.LeftOut,
            Active = null,
            Errors = [.. state.Errors, error],
        };
    }

    private static InstanceState Reject(
        InstanceCandidate definition,
        IServiceConfiguration? lastGood,
        IReadOnlyList<InstanceError> errors
    ) =>
        new(
            definition.Name,
            definition.Service,
            definition.Source,
            definition.BaseUrl,
            definition.Enabled,
            lastGood is null ? InstanceStatus.LeftOut : InstanceStatus.ChangeRejected,
            lastGood,
            errors
        );
}
