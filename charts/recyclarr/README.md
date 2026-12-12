# Recyclarr

Runs the [Recyclarr](https://recyclarr.dev) server, which syncs TRaSH Guides settings to Sonarr and
Radarr, or a CronJob that syncs on a schedule without a server. The chart version is the Recyclarr
version.

## Install

The server requires an API key unless sign-in is turned off with `auth.disabled`. This example keeps
the key in a Secret you create:

```bash
kubectl create secret generic recyclarr-api-key \
  --from-literal=api-key="$(openssl rand -hex 32)"
helm install recyclarr oci://ghcr.io/recyclarr/charts/recyclarr \
  --set apiKey.existingSecret=recyclarr-api-key
```

To sign in to the web UI, set `auth.local` (a username and password), `auth.oidc` (an identity
provider), or both. The OIDC client ID and client secret can both come from an existing Secret, such
as one an identity-provider operator writes. `ingress` or `httpRoute` routes a host name to the web
UI. Add your configuration files with `configs.files` or `configs.existingConfigMap`. Run
`helm show values oci://ghcr.io/recyclarr/charts/recyclarr` to see every value with its description.

## Scheduled syncs without a server

With `controller.kind: CronJob`, the chart runs no server. On the `cronJob.schedule` (midnight by
default), a Job runs `recyclarr sync --log` for every enabled instance in your configuration files
and exits; the Job fails when the sync fails. Its pod log holds timestamped log lines rather than
the tables a terminal shows. No API key is needed, and settings that need the server (`apiKey`,
`auth`, `ingress`, `httpRoute`, `serviceMonitor`, `prometheusRule`, `grafanaDashboard`) fail the
install. Deployment and CronJob use the same storage claims, so switching between them keeps sync
state.

```bash
helm install recyclarr oci://ghcr.io/recyclarr/charts/recyclarr \
  --set controller.kind=CronJob --set persistence.data.enabled=true
```

`persistence.data.enabled` keeps the downloaded guides between runs. A claim the chart creates stays
unbound until the first run, so with a StorageClass that binds on first use
(`WaitForFirstConsumer`), `helm install --wait` and Flux time out. Install without waiting, use a
StorageClass that binds immediately, use existing claims, or start a run right away with
`kubectl create job --from=cronjob/recyclarr recyclarr-first-run`.

## Documentation

The [Kubernetes install guide](https://recyclarr.dev/guide/installation/kubernetes/) covers
configuration files, secrets, storage, monitoring, resource sizing, and scheduled syncs.
