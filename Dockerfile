# The image packages binaries published outside Docker, so it ships the same framework-dependent
# musl builds as the release archives. Publish each target platform's runtime first, e.g.:
#   ci/publish.sh linux-musl-x64 --no-single-file
# BuildKit builds only the stage matching the target platform, so other runtimes may be absent.
FROM scratch AS binaries-amd64
COPY --link publish/linux-musl-x64/ /

FROM scratch AS binaries-arm64
COPY --link publish/linux-musl-arm64/ /

FROM scratch AS binaries-arm
COPY --link publish/linux-musl-arm/ /

FROM binaries-$TARGETARCH AS binaries

# Enable globalization and time zones:
# https://github.com/dotnet/dotnet-docker/blob/main/samples/enable-globalization.md
FROM mcr.microsoft.com/dotnet/aspnet:11.0-alpine

LABEL name="recyclarr" \
  org.opencontainers.image.source="https://github.com/recyclarr/recyclarr" \
  org.opencontainers.image.url="https://recyclarr.dev" \
  org.opencontainers.image.licenses="MIT"

# Read below for the reasons why COMPlus_EnableDiagnostics is set:
# https://github.com/dotnet/docs/issues/10217
# https://github.com/dotnet/runtime/issues/96227
#
# The server always listens on all interfaces at 7982; users remap the port with Docker. An
# explicit URL makes the server ignore server.bind_address and server.port from settings.yml.
# ASPNETCORE_HTTP_PORTS is cleared so the base image's 8080 default does not compete with it.
# RECYCLARR_SERVER_URL makes `docker exec <container> recyclarr ...` use this server instead of
# starting a private one against the same /config. entrypoint.sh clears it when the container runs
# a command other than the server, such as a one-off `recyclarr sync`, so that CLI starts its own
# server.
#
# entrypoint.sh rejects v8-style bare CLI arguments with a pointer to `recyclarr <command>` and runs
# anything else through exec, so tini still signals the process directly.
#
# RECYCLARR_API_KEY has no default: the server refuses to start without it. Users set it on the
# container, and both the server and `docker exec` CLI commands read it.
ENV PATH="${PATH}:/app/recyclarr" \
    RECYCLARR_CONFIG_DIR=/config \
    ASPNETCORE_URLS=http://0.0.0.0:7982 \
    ASPNETCORE_MANAGEMENTPORT=7983 \
    ASPNETCORE_HTTP_PORTS= \
    RECYCLARR_SERVER_URL=http://127.0.0.1:7982 \
    COMPlus_EnableDiagnostics=0

RUN set -ex; \
    apk add --no-cache bash tzdata git tini; \
    mkdir -p /config /data && chown 1000:1000 /config /data;

COPY --link --from=binaries / /app/recyclarr/
COPY --link --chmod=555 docker/entrypoint.sh /entrypoint.sh

USER 1000:1000
VOLUME /config
EXPOSE 7982 7983

# 127.0.0.1, not localhost: busybox wget tries ::1 first, and the server listens on IPv4 only.
# The server listens before it downloads guides. The long start period covers slow storage, where
# database migrations after an upgrade can take a while.
HEALTHCHECK --start-period=5m CMD wget -q --spider http://127.0.0.1:7983/livez || exit 1

ENTRYPOINT ["/sbin/tini", "--", "/entrypoint.sh"]
CMD ["recyclarr-server"]
