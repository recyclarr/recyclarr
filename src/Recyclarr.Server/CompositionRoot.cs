using System.IO.Abstractions;
using System.Text.Json;
using System.Text.Json.Serialization;
using Autofac;
using Autofac.Extras.Ordering;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Recyclarr.Common;
using Recyclarr.Pipelines;
using Recyclarr.Platform;
using Recyclarr.ResourceProviders;
using Recyclarr.Server.Api.Auth;
using Recyclarr.Server.Api.Auth.Oidc;
using Recyclarr.Server.Diagnostics;
using Recyclarr.Server.Features.Instances;
using Recyclarr.Server.Features.Instances.Configuration;
using Recyclarr.Server.Hosting;
using Recyclarr.Server.Instances;
using Recyclarr.Server.Logging;
using Recyclarr.Server.Observability;
using Recyclarr.Server.Persistence;
using Recyclarr.Server.Resources;
using Recyclarr.Server.Sync;
using Recyclarr.Server.Sync.Notifications;
using Recyclarr.Server.Sync.Notifications.Apprise;
using Recyclarr.Server.Sync.Progress;
using Recyclarr.Server.Sync.Results;
using Recyclarr.Server.Sync.Schedule;
using Recyclarr.Server.WebUi;
using Recyclarr.Settings.Models;
using Recyclarr.Sync;
using Refit;
using Serilog.Events;
using LoggingLevelSwitch = Serilog.Core.LoggingLevelSwitch;

namespace Recyclarr.Server;

internal static class CompositionRoot
{
    private static readonly RefitSettings AppriseRefitSettings = new()
    {
        ContentSerializer = new SystemTextJsonContentSerializer(
            new JsonSerializerOptions
            {
                DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
                PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
                Converters = { new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower) },
            }
        ),
        CaptureRequestContent = true,
    };

    // Overload for tests and other in-process hosts: default standalone logging.
    public static void Setup(ContainerBuilder builder) =>
        Setup(builder, LogEventLevel.Information, ServerMode.Persistent);

    public static void Setup(ContainerBuilder builder, LogEventLevel logLevel, ServerMode mode)
    {
        // Needed for Autofac.Extras.Ordering
        builder.RegisterSource<OrderedRegistrationSource>();

        RegisterLogger(builder, logLevel);
        RegisterPersistence(builder, mode);
        RegisterNotifications(builder);

        builder.RegisterModule<CoreAutofacModule>();
        builder.RegisterModule<PipelineAutofacModule>();
        builder.RegisterModule<ResourceProviderAutofacModule>();

        builder.RegisterType<DataDirectoryLock>().SingleInstance();
        builder.RegisterType<ServerApiKey>().SingleInstance();
        builder.RegisterType<SignInSettings>().SingleInstance();
        builder
            .Register<ApiAccess>(c =>
            {
                var settings = c.Resolve<SignInSettings>();
                if (settings.NoAuth)
                {
                    return new NoAuthAccess(c.Resolve<ILogger>());
                }

                // Fail closed: resolving the key validates it, so a server that checks
                // credentials never starts without one (ADR-027).
                c.Resolve<ServerApiKey>();
                return new CredentialAccess();
            })
            .SingleInstance();
        builder.RegisterType<SignInIdentityCheck>();
        builder.RegisterType<FailedSignInLimit>().SingleInstance();
        builder.RegisterType<PendingOidcSignIns>().SingleInstance();
        builder
            .Register<IOidcProvider>(c => new OidcProvider(
                c.Resolve<SignInSettings>().Oidc
                    ?? throw new InvalidOperationException(
                        "The OIDC provider is resolved only when OIDC sign-in is on"
                    ),
                c.Resolve<IHttpClientFactory>()
            ))
            .SingleInstance();
        builder.RegisterType<DatabaseBrowserSessionStore>().As<IBrowserSessionStore>();
        builder.RegisterType<ConsoleReadySignal>().As<IReadySignal>().SingleInstance();
        builder.RegisterType<ListenUrls>();
        builder.RegisterType<ManagementPort>();
        builder.Register(_ => WebUiFiles.Embedded()).SingleInstance();

        RegisterSyncServices(builder);
    }

    private static void RegisterSyncServices(ContainerBuilder builder)
    {
        builder.RegisterType<ServerConfigLoader>();
        builder.RegisterType<ResourceCoordinator>().SingleInstance();
        builder.RegisterType<ServerDiagnostics>().SingleInstance();
        builder.RegisterType<ConfigInputs>();
        builder.RegisterType<ConfigFileNames>();
        builder.RegisterType<ApiInstanceCandidates>();
        builder.RegisterType<InstanceServiceCaller>();
        builder.RegisterType<LiveVersionReader>();
        builder.RegisterType<InstanceConfigurationSource>();

        builder.RegisterInstance(TimeProvider.System);
        builder.RegisterType<DatabaseSyncJobStore>().As<ISyncJobStore>().SingleInstance();
        builder
            .RegisterType<DatabaseInstanceStore>()
            .As<IInstanceRegistry>()
            .As<IApiInstanceStore>()
            .SingleInstance();

        builder.RegisterType<SyncJobLauncher>();
        builder.RegisterType<SyncJobExecution>();
        builder.RegisterType<ScheduledSyncTrigger>();
        builder
            .Register(c =>
                SyncSchedule.Create(
                    c.Resolve<IOptions<ServerSettings>>().Value.Schedule,
                    c.Resolve<ServerMode>(),
                    c.Resolve<TimeProvider>()
                )
            )
            .SingleInstance();
        builder.RegisterType<SyncJobFinalizer>();
        builder.RegisterType<SyncJobTelemetry>().SingleInstance();
        builder.RegisterType<NotificationService>().InstancePerMatchingLifetimeScope("run");
        builder
            .Register<INotificationService>(c =>
            {
                var settings = c.Resolve<IOptions<NotificationSettings>>().Value;
                return settings.Apprise is not null
                    ? c.Resolve<NotificationService>()
                    : new NoopNotificationService();
            })
            .InstancePerMatchingLifetimeScope("run");
        builder.RegisterMatchingScope("run", b =>
        {
            b.RegisterType<SyncJobRunner>();
            b.RegisterType<SyncJobProgress>();
            b.RegisterType<SyncResultLogger>();
            b.RegisterType<ServerSyncFaultReporter>().As<ISyncFaultReporter>();
        });
    }

    private static void RegisterNotifications(ContainerBuilder builder)
    {
        builder.RegisterType<AppriseNotificationApiService>().As<IAppriseNotificationApiService>();
        builder
            .Register(c =>
            {
                var factory = c.Resolve<IHttpClientFactory>();
                var settings = c.Resolve<IOptions<NotificationSettings>>().Value;
                var apprise = settings.Apprise
                    ?? throw new InvalidOperationException(
                        "No Apprise notification settings have been defined"
                    );
                var client = factory.CreateClient("apprise");
                client.BaseAddress = apprise.BaseUrl;
                return RestService.For<IAppriseApi>(client, AppriseRefitSettings);
            })
            .As<IAppriseApi>();
        builder.Register(c =>
        {
            var settings = c.Resolve<IOptions<NotificationSettings>>().Value;
            return VerbosityOptions.From(settings.Verbosity);
        });
    }

    private static void RegisterPersistence(ContainerBuilder builder, ServerMode mode)
    {
        builder.Register(_ => mode);
        builder
            .Register(c =>
                mode == ServerMode.Persistent
                    ? ServerDatabase.File(c.Resolve<IAppPaths>().StateDirectory.File("server.db"))
                    : ServerDatabase.InMemory()
            )
            .SingleInstance();
        builder
            .Register(c => DatabaseContextFactory.Server(c.Resolve<ServerDatabase>()))
            .As<IDbContextFactory<ServerDbContext>>()
            .SingleInstance();
    }

    private static void RegisterLogger(ContainerBuilder builder, LogEventLevel logLevel)
    {
        builder.Register(_ => new LoggingLevelSwitch(logLevel)).SingleInstance();
        builder.RegisterType<ServerLogger>().SingleInstance();
        builder.RegisterType<ServerLogJanitor>();
    }
}
