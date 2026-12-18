using System.IO.Abstractions;
using Recyclarr.Common;
using Recyclarr.Config.Parsing.ErrorHandling;
using Recyclarr.Config.Parsing.PostProcessing;
using Recyclarr.Config.Parsing.PostProcessing.ConfigMerging;
using Recyclarr.Logging;
using Recyclarr.TrashGuide;
using Serilog.Context;

namespace Recyclarr.Config.Parsing;

/// <summary>
/// One instance section of a config file. <see cref="Error"/> is set when post-processing the
/// instance failed, for example when an include does not resolve; <see cref="Yaml"/> is then the
/// section as written.
/// </summary>
public record LoadedConfigYaml
{
    public required string InstanceName { get; init; }
    public required SupportedServices ServiceType { get; init; }
    public required ServiceConfigYaml Yaml { get; init; }
    public IFileInfo? YamlPath { get; init; }
    public ConfigLoadError? Error { get; init; }
}

/// <summary>Why an instance section failed post-processing, and documentation pages about it.</summary>
public sealed record ConfigLoadError(string Message, IReadOnlyList<DocumentationLink> Links);

public class ConfigurationLoader(
    ILogger log,
    ConfigParser parser,
    IOrderedEnumerable<IConfigPostProcessor> postProcessors
)
{
    public IReadOnlyCollection<LoadedConfigYaml> Load(IFileInfo file)
    {
        log.Debug("Loading config file: {File}", file);
        using var logScope = LogContext.PushProperty(LogProperty.Scope, file.Name);
        return ProcessLoadedConfigs(parser.Load<RootConfigYaml>(file))
            .Select(x => x with { YamlPath = file })
            .ToList();
    }

    public IReadOnlyCollection<LoadedConfigYaml> Load(string yaml)
    {
        return ProcessLoadedConfigs(parser.Load<RootConfigYaml>(yaml));
    }

    public IReadOnlyCollection<LoadedConfigYaml> Load(Func<TextReader> streamFactory)
    {
        return ProcessLoadedConfigs(parser.Load<RootConfigYaml>(streamFactory));
    }

    // Each instance is post-processed on its own, so an include that fails affects only the
    // instance that uses it.
    private List<LoadedConfigYaml> ProcessLoadedConfigs(RootConfigYaml? config)
    {
        if (config is null)
        {
            return [];
        }

        if (config.IsConfigEmpty())
        {
            log.Warning("Configuration is empty");
        }

        return
        [
            .. ProcessEach(
                config.Radarr,
                SupportedServices.Radarr,
                x => new RootConfigYaml { Radarr = x },
                x => x.Radarr
            ),
            .. ProcessEach(
                config.Sonarr,
                SupportedServices.Sonarr,
                x => new RootConfigYaml { Sonarr = x },
                x => x.Sonarr
            ),
        ];
    }

    private IEnumerable<LoadedConfigYaml> ProcessEach<T>(
        IReadOnlyDictionary<string, T?>? configs,
        SupportedServices serviceType,
        Func<Dictionary<string, T?>, RootConfigYaml> wrap,
        Func<RootConfigYaml, IReadOnlyDictionary<string, T?>?> unwrap
    )
        where T : ServiceConfigYaml
    {
        foreach (var (name, yaml) in configs ?? new Dictionary<string, T?>())
        {
            if (yaml is null)
            {
                continue;
            }

            var loaded = new LoadedConfigYaml
            {
                InstanceName = name,
                ServiceType = serviceType,
                Yaml = yaml,
            };

            yield return Process(
                loaded,
                wrap(new Dictionary<string, T?> { [name] = yaml }),
                unwrap
            );
        }
    }

    private LoadedConfigYaml Process<T>(
        LoadedConfigYaml loaded,
        RootConfigYaml config,
        Func<RootConfigYaml, IReadOnlyDictionary<string, T?>?> unwrap
    )
        where T : ServiceConfigYaml
    {
        try
        {
            var processed = postProcessors.Aggregate(config, (current, processor) =>
                processor.Process(current)
            );
            return unwrap(processed)?.GetValueOrDefault(loaded.InstanceName) is { } result
                ? loaded with
                {
                    Yaml = result,
                }
                : loaded;
        }
        catch (YamlIncludeException e)
        {
            return loaded with { Error = Describe(e) };
        }
    }

    private static ConfigLoadError Describe(YamlIncludeException e) =>
        e.InnerException is ConfigParsingException parse
            ? new ConfigLoadError($"{e.Message}: {parse.Message}", parse.Links)
            : new ConfigLoadError(e.Message, []);
}
