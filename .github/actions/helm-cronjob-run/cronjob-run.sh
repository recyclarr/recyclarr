#!/usr/bin/env bash
set -euo pipefail

# The CI values install a CronJob without configs. Its run reaches its own temporary server, which
# answers with this message, and then fails because there is nothing to sync.
readonly reached_server="No instances are configured"

cronjob=$(kubectl get cronjobs --all-namespaces --selector app.kubernetes.io/name=recyclarr \
  --output jsonpath='{range .items[*]}{.metadata.namespace}/{.metadata.name}{"\n"}{end}')
if [[ $(wc -l <<<"$cronjob") -ne 1 || -z $cronjob ]]; then
  echo "::error::Expected one Recyclarr CronJob from the install test, found: ${cronjob:-none}"
  exit 1
fi
namespace=${cronjob%%/*}
name=${cronjob#*/}

kubectl --namespace "$namespace" create job --from="cronjob/$name" ci-run
if ! kubectl --namespace "$namespace" wait --for=condition=failed job/ci-run --timeout=300s; then
  kubectl --namespace "$namespace" describe job/ci-run
fi
out=$(kubectl --namespace "$namespace" logs job/ci-run 2>&1) || true
if [[ $out != *"$reached_server"* ]]; then
  echo "::error::The CronJob run did not reach its own temporary server"
  echo "$out"
  exit 1
fi
