#!/usr/bin/env bash
set -euo pipefail

# Inputs (environment):
#   CHART_DIR  path to the chart

render() {
  helm template t "$CHART_DIR" "$@" >/dev/null
}

# errexit ignores commands negated with !, so each rejection is checked explicitly
reject() {
  if helm template t "$CHART_DIR" "$@" >/dev/null 2>&1; then
    echo "::error::Rendered values that must be rejected: $*"
    exit 1
  fi
}

key=--set=apiKey.value=0123456789abcdef0123456789abcdef
source=(--set=persistence.state.dataSourceRef.apiGroup=snapshot.storage.k8s.io
  --set=persistence.state.dataSourceRef.kind=VolumeSnapshot
  --set=persistence.state.dataSourceRef.name=s)
local_user=(--set=auth.local.username=admin --set=auth.local.password.existingSecret=login)
oidc=(--set=auth.oidc.issuer=https://id.example.com
  --set=auth.oidc.clientId.existingSecret=oidc --set=auth.oidc.clientSecret.existingSecret=oidc
  --set=auth.oidc.redirectUrl=https://r.example.com/api/v1/auth/oidc/callback)

render "$key"
render "$key" "${source[@]}"
render "$key" "${source[@]}" --set=controller.kind=StatefulSet --set=persistence.data.enabled=true
render --set=apiKey.existingSecret=s \
  --set=configs.existingConfigMap=c --set=includes.existingConfigMap=i \
  --set=settings.existingConfigMap=st --set=persistence.state.existingClaim=pvc \
  --set=persistence.data.enabled=true --set=persistence.data.existingClaim=data \
  --set=serviceMonitor.enabled=true --set=prometheusRule.enabled=true \
  --set=grafanaDashboard.enabled=true --set=grafanaDashboard.grafanaOperator.enabled=true \
  --set=grafanaDashboard.grafanaOperator.matchLabels.dashboards=grafana \
  --set=priorityClassName=p --set=imagePullSecrets[0].name=reg \
  --set=httpRoute.enabled=true --set=httpRoute.parentRefs[0].name=gw
render "$key" "${local_user[@]}"
render "$key" "${oidc[@]}"
render "${source[@]}" --set=controller.kind=CronJob --set=persistence.data.enabled=true \
  --set=cronJob.schedule='15 3 * * *' --set=cronJob.timeZone=Etc/UTC \
  --set=cronJob.suspend=true --set=cronJob.backoffLimit=1 \
  --set=cronJob.successfulJobsHistoryLimit=5 --set=cronJob.failedJobsHistoryLimit=0 \
  --set=schedulingGates[0].name=example.com/gate

reject
reject --set=apiKey.value=short
reject "$key" --set=apiKey.existingSecret=s
reject "$key" "${oidc[@]}" --set=auth.oidc.clientId.value=recyclarr
reject "$key" --set=configs.existingConfigMap=c --set=configs.files.a\\.yml=b
reject "$key" --set=configs.files.a\\.txt=b
reject "$key" --set=persistance.state.enabled=false
reject "$key" --set=persistence.data.enabled=true \
  --set=persistence.state.existingClaim=pvc --set=persistence.data.existingClaim=pvc
reject "$key" --set=service.port=7983
reject "$key" --set=env[0].name=RECYCLARR_API_KEY --set=env[0].value=k
reject "$key" --set=env[0].name=RECYCLARR_API_KEY_FILE --set=env[0].value=/k
reject "$key" --set=controller.kind=DaemonSet
reject --set=controller.kind=CronJob --set=cronJob.schedule=
reject --set=controller.kind=CronJob --set=cronJob.backoffLimit=-1
reject --set=controller.kind=CronJob --set=cronJob.timeZone=
reject --set=controller.kind=CronJob --set=cronJob.failedJobsHistoryLimit=-1
reject "$key" --set=schedulingGates[0].gate=example.com/gate
reject "$key" "${source[@]}" --set=persistence.state.existingClaim=pvc
reject "$key" "${source[@]}" --set=persistence.state.enabled=false
reject "$key" --set=persistence.state.dataSourceRef.kind=VolumeSnapshot \
  --set=persistence.state.dataSourceRef.name=s
reject "$key" --set=prometheusRule.enabled=true
reject "$key" --set=grafanaDashboard.enabled=true \
  --set=grafanaDashboard.grafanaOperator.enabled=true
