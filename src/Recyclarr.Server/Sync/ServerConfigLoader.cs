using System.IO.Abstractions;
using FluentValidation;
using Recyclarr.Common;
using Recyclarr.Config.Models;
using Recyclarr.Config.Parsing;
using Recyclarr.Config.Parsing.ErrorHandling;
using Recyclarr.Server.Api;
using Recyclarr.Server.Instances;

namespace Recyclarr.Server.Sync;

/// <summary>
/// Every YAML instance definition a load found, each with its configuration or its errors, plus
/// the files that could not be read and the deprecations found.
/// </summary>
internal sealed record ServerConfigLoad(
    IReadOnlyList<InstanceCandidate> Candidates,
    IReadOnlyList<ConfigFileFailure> FileFailures,
    IReadOnlyList<ConfigDeprecation> Deprecations
);

/// <summary>A deprecated property and the configuration file it was found in, when known.</summary>
internal sealed record ConfigDeprecation(string? FileName, string Message);

/// <summary>
/// Loads the server's YAML configuration and resolves it against the guide data bound to the
/// current scope (ADR-019). Each instance is checked on its own, so one invalid instance or
/// unreadable file never hides the others; clashes between instances are judged later, by
/// <see cref="InstancePool"/>, against every source.
/// </summary>
internal sealed class ServerConfigLoader(
    ILogger log,
    IConfigurationFinder finder,
    ConfigurationLoader loader,
    IValidator<ServiceConfigYaml> yamlValidator,
    IValidator<IServiceConfiguration> validator,
    IConfigDiagnosticCollector diagnosticCollector
)
{
    public ServerConfigLoad LoadServerConfiguration()
    {
        var loaded = new List<LoadedConfigYaml>();
        var failures = new List<ConfigFileFailure>();
        var deprecations = new List<ConfigDeprecation>();
        foreach (var file in FindConfigFiles(failures))
        {
            // The collector is shared by every file in this load, so the deprecations a file adds
            // are the ones past the count before it loaded.
            var deprecationsBefore = diagnosticCollector.Deprecations.Count;
            if (LoadFile(file, loaded) is { } failure)
            {
                failures.Add(failure);
            }

            deprecations.AddRange(
                diagnosticCollector
                    .Deprecations.Skip(deprecationsBefore)
                    .Select(x => new ConfigDeprecation(file.Name, x))
            );
        }

        var candidates = loaded.Select(Check).ToList();
        Log(candidates, failures, deprecations);
        return new ServerConfigLoad(candidates, failures, deprecations);
    }

    // Adds the file's instance definitions to loaded, or returns why the file could not be read.
    private ConfigFileFailure? LoadFile(IFileInfo file, List<LoadedConfigYaml> loaded)
    {
        try
        {
            loaded.AddRange(loader.Load(file));
            return null;
        }
        catch (ConfigParsingException e)
        {
            return new ConfigFileFailure(file, Describe(e));
        }
    }

    private static string Describe(ConfigParsingException e) =>
        e.Line > 0 ? $"line {e.Line}: {e.Message}" : e.Message;

    private InstanceCandidate Check(LoadedConfigYaml loaded)
    {
        var source = new YamlInstanceSource(
            loaded.YamlPath
                ?? throw new InvalidOperationException("Loaded YAML instance has no file")
        );

        if (loaded.Error is { } error)
        {
            return Invalid([ConfigError(error)]);
        }

        // YAML section checks name YAML paths, not instance settings, so their errors have no field
        var yamlResult = yamlValidator.Validate(loaded.Yaml);
        if (!yamlResult.IsValid)
        {
            return Invalid(yamlResult.Errors.Select(x => ConfigError(x.ErrorMessage)));
        }

        IServiceConfiguration config;
        try
        {
            config = loaded.Yaml switch
            {
                RadarrConfigYaml radarr => radarr.ToRadarrConfiguration(
                    loaded.InstanceName,
                    source
                ),
                SonarrConfigYaml sonarr => sonarr.ToSonarrConfiguration(
                    loaded.InstanceName,
                    source
                ),
                _ => throw new InvalidOperationException("Unknown config type"),
            };
        }
        catch (FormatException e)
        {
            return Invalid([ConfigError(e.Message)]);
        }

        var result = validator.Validate(config);
        return result.IsValid
            ? new InstanceCandidate(
                loaded.InstanceName,
                loaded.ServiceType,
                source,
                loaded.Yaml.BaseUrl,
                config.Enabled,
                config,
                []
            )
            : Invalid(result.Errors.Select(InstanceError.From));

        InstanceCandidate Invalid(IEnumerable<InstanceError> errors) =>
            new(
                loaded.InstanceName,
                loaded.ServiceType,
                source,
                loaded.Yaml.BaseUrl,
                loaded.Yaml.Enabled ?? true,
                null,
                [.. errors]
            );
    }

    // YAML checks word their own errors; the server publishes them under one general code.
    private static InstanceError ConfigError(string message) =>
        InstanceError.Of(ProblemCodes.InvalidInstanceConfig, message);

    private void Log(
        List<InstanceCandidate> candidates,
        List<ConfigFileFailure> failures,
        List<ConfigDeprecation> deprecations
    )
    {
        foreach (var failure in failures)
        {
            log.Error(
                "Config file {File} could not be read: {Message}",
                failure.File?.Name ?? "unknown",
                failure.Message
            );
        }

        foreach (var candidate in candidates)
        {
            foreach (var error in candidate.Errors)
            {
                log.Error("Invalid instance {Instance}: {Message}", candidate.Name, error.Message);
            }
        }

        foreach (var deprecation in deprecations)
        {
            log.Warning("[DEPRECATED] {Message}", deprecation.Message);
        }
    }

    // A server without configuration still serves guide data; it has nothing to sync.
    private IReadOnlyCollection<IFileInfo> FindConfigFiles(List<ConfigFileFailure> failures)
    {
        try
        {
            return finder.GetConfigFiles();
        }
        catch (NoConfigurationFilesException)
        {
            return [];
        }
        catch (ConflictingYamlFilesException e)
        {
            failures.Add(new ConfigFileFailure(null, e.Message));
            return [];
        }
    }
}
