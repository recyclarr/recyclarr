{{- define "recyclarr.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Names are truncated to 63 characters, the DNS label limit. A release name that already contains
the chart name is used as is.
*/}}
{{- define "recyclarr.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{- define "recyclarr.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "recyclarr.labels" -}}
helm.sh/chart: {{ include "recyclarr.chart" . }}
{{ include "recyclarr.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{- define "recyclarr.selectorLabels" -}}
app.kubernetes.io/name: {{ include "recyclarr.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{- define "recyclarr.image" -}}
{{ printf "%s:%s" .Values.image.repository (.Values.image.tag | default .Chart.AppVersion) | quote }}
{{- end }}

{{- define "recyclarr.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "recyclarr.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/*
Name of the Secret the chart creates for sign-in secrets given as values.
*/}}
{{- define "recyclarr.authSecretName" -}}
{{- printf "%s-auth" (include "recyclarr.fullname" .) }}
{{- end }}

{{/*
Where one secret comes from, as YAML {secret, key}: the user's existing Secret and key, or the
chart's Secret and the key it stores the value under. Empty when neither existingSecret nor value
is set. Fails when both are set. Call with (dict "values" <secret values> "path" "apiKey"
"secret" <chart Secret name> "key" <chart Secret key>).
*/}}
{{- define "recyclarr.secretSource" -}}
{{- if and .values.existingSecret .values.value }}
{{- fail (printf "Set only one of %s.existingSecret and %s.value" .path .path) }}
{{- end }}
{{- if .values.existingSecret }}
{{- dict "secret" .values.existingSecret "key" .values.existingSecretKey | toYaml }}
{{- else if .values.value }}
{{- dict "secret" .secret "key" .key | toYaml }}
{{- end }}
{{- end }}

{{/*
auth.oidc.clientId in the shape of the other secret values, as YAML: a literal string becomes
{value}, and existingSecretKey defaults to client-id. Empty when clientId is unset.
*/}}
{{- define "recyclarr.oidcClientId" -}}
{{- $clientId := .Values.auth.oidc.clientId }}
{{- if kindIs "string" $clientId }}
{{- $clientId = dict "value" $clientId }}
{{- end }}
{{- with $clientId }}
{{- merge (dict) . (dict "existingSecretKey" "client-id") | toYaml }}
{{- end }}
{{- end }}

{{/*
The secrets the server reads from files, as a YAML list of {variable, file, secret, key}: the
variable names the file under /secrets, which the chart mounts from the Secret's key. Fails
rendering for sign-in settings the server would reject at startup.
*/}}
{{- define "recyclarr.secretFiles" -}}
{{- $auth := .Values.auth }}
{{- $files := list }}
{{- $apiKey := include "recyclarr.secretSource" (dict "values" .Values.apiKey "path" "apiKey"
  "secret" (printf "%s-api-key" (include "recyclarr.fullname" .))
  "key" .Values.apiKey.existingSecretKey) | fromYaml }}
{{- if $apiKey }}
{{- $files = append $files (merge (dict "variable" "RECYCLARR_API_KEY_FILE" "file" "api-key") $apiKey) }}
{{- else if not $auth.disabled }}
{{- fail "Set apiKey.existingSecret or apiKey.value; the server requires an API key unless auth.disabled is true" }}
{{- end }}
{{- $password := include "recyclarr.secretSource" (dict "values" $auth.local.password
  "path" "auth.local.password" "secret" (include "recyclarr.authSecretName" .) "key" "password")
  | fromYaml }}
{{- if ne (empty $auth.local.username) (empty $password) }}
{{- fail "Set both auth.local.username and auth.local.password to turn on local sign-in, or neither to leave it off" }}
{{- end }}
{{- if $password }}
{{- if $auth.disabled }}
{{- fail "auth.disabled turns sign-in off, so it cannot be combined with auth.local; set only one of them" }}
{{- end }}
{{- $files = append $files (merge (dict "variable" "RECYCLARR_AUTH_PASSWORD_FILE" "file" "password") $password) }}
{{- end }}
{{- $oidc := $auth.oidc }}
{{- $clientId := include "recyclarr.secretSource" (dict
  "values" (include "recyclarr.oidcClientId" . | fromYaml) "path" "auth.oidc.clientId"
  "secret" (include "recyclarr.authSecretName" .) "key" "oidc-client-id") | fromYaml }}
{{- $clientSecret := include "recyclarr.secretSource" (dict "values" $oidc.clientSecret
  "path" "auth.oidc.clientSecret" "secret" (include "recyclarr.authSecretName" .)
  "key" "oidc-client-secret") | fromYaml }}
{{- if or $oidc.issuer $clientId $clientSecret $oidc.redirectUrl $oidc.allowedSubject $oidc.allowedEmail $oidc.autoRedirect }}
{{- $required := dict "issuer" $oidc.issuer "clientId" $clientId "clientSecret" $clientSecret "redirectUrl" $oidc.redirectUrl }}
{{- $missing := list }}
{{- range $name := list "issuer" "clientId" "clientSecret" "redirectUrl" }}
{{- if not (index $required $name) }}
{{- $missing = append $missing (printf "auth.oidc.%s" $name) }}
{{- end }}
{{- end }}
{{- with $missing }}
{{- fail (printf "OIDC sign-in is partly configured; also set %s" (join ", " .)) }}
{{- end }}
{{- if $auth.disabled }}
{{- fail "auth.disabled turns sign-in off, so it cannot be combined with auth.oidc; set only one of them" }}
{{- end }}
{{- if and $oidc.allowedSubject $oidc.allowedEmail }}
{{- fail "Set only one of auth.oidc.allowedSubject and auth.oidc.allowedEmail" }}
{{- end }}
{{- if and $oidc.autoRedirect $password }}
{{- fail "auth.oidc.autoRedirect skips the sign-in page, so it cannot be combined with auth.local; remove one of them" }}
{{- end }}
{{- $files = append $files (merge (dict "variable" "RECYCLARR_AUTH_OIDC_CLIENT_ID_FILE" "file" "oidc-client-id") $clientId) }}
{{- $files = append $files (merge (dict "variable" "RECYCLARR_AUTH_OIDC_CLIENT_SECRET_FILE" "file" "oidc-client-secret") $clientSecret) }}
{{- end }}
{{- toYaml $files }}
{{- end }}

{{/*
The sign-in variables that are not secrets, as a YAML env list; empty entries are left out so the
server applies its defaults.
*/}}
{{- define "recyclarr.authEnv" -}}
{{- $auth := .Values.auth }}
{{- $env := list }}
{{- if $auth.disabled }}
{{- $env = append $env (dict "name" "RECYCLARR_AUTH_DISABLED" "value" "true") }}
{{- end }}
{{- with $auth.sessionDays }}
{{- /* Helm reads numbers as floats, which print in exponent form from 1e6 up. */}}
{{- $env = append $env (dict "name" "RECYCLARR_AUTH_SESSION_DAYS" "value" (toString (int64 .))) }}
{{- end }}
{{- with $auth.local.username }}
{{- $env = append $env (dict "name" "RECYCLARR_AUTH_USERNAME" "value" .) }}
{{- end }}
{{- $oidc := dict
  "ISSUER" $auth.oidc.issuer
  "REDIRECT_URL" $auth.oidc.redirectUrl
  "ALLOWED_SUBJECT" $auth.oidc.allowedSubject
  "ALLOWED_EMAIL" $auth.oidc.allowedEmail
  "AUTO_REDIRECT" (ternary "true" "" $auth.oidc.autoRedirect) }}
{{- range $name := list "ISSUER" "REDIRECT_URL" "ALLOWED_SUBJECT" "ALLOWED_EMAIL" "AUTO_REDIRECT" }}
{{- with index $oidc $name }}
{{- $env = append $env (dict "name" (printf "RECYCLARR_AUTH_OIDC_%s" $name) "value" .) }}
{{- end }}
{{- end }}
{{- with $env }}
{{- toYaml . }}
{{- end }}
{{- end }}

{{/*
The sign-in modes the values turn on, as a YAML list in the order the server's sign-in options
list them.
*/}}
{{- define "recyclarr.signInMethods" -}}
{{- $auth := .Values.auth }}
{{- $methods := list }}
{{- if $auth.disabled }}
{{- $methods = list "none" }}
{{- else }}
{{- if $auth.local.username }}
{{- $methods = append $methods "local" }}
{{- end }}
{{- if $auth.oidc.issuer }}
{{- $methods = append $methods "oidc" }}
{{- end }}
{{- end }}
{{- toYaml $methods }}
{{- end }}

{{/*
The user's env entries as YAML, or empty when there are none. Fails when an entry sets an API key
or sign-in variable: the chart sets those from apiKey and auth, and checks them while rendering.
*/}}
{{- define "recyclarr.env" -}}
{{- range .Values.env }}
{{- if has .name (list "RECYCLARR_API_KEY" "RECYCLARR_API_KEY_FILE") }}
{{- fail (printf "env cannot set %s; the chart sets the API key from apiKey" .name) }}
{{- end }}
{{- if hasPrefix "RECYCLARR_AUTH_" .name }}
{{- fail (printf "env cannot set %s; the chart sets sign-in from auth" .name) }}
{{- end }}
{{- end }}
{{- with .Values.env }}
{{- toYaml . }}
{{- end }}
{{- end }}

{{/*
Name of the ConfigMap for one file source (configs, includes, or settings), or empty when the
source is unset. Call with (dict "root" $ "source" "configs").
*/}}
{{- define "recyclarr.configMapName" -}}
{{- $values := index .root.Values .source }}
{{- $inline := ternary $values.content $values.files (eq .source "settings") }}
{{- if and $values.existingConfigMap $inline }}
{{- fail (printf "Set only one of %s.existingConfigMap and its inline files or content" .source) }}
{{- end }}
{{- if $values.existingConfigMap }}
{{- $values.existingConfigMap }}
{{- else if $inline }}
{{- printf "%s-%s" (include "recyclarr.fullname" .root) .source }}
{{- end }}
{{- end }}

{{/*
Name of the PersistentVolumeClaim for one volume (state or data), or empty when its persistence
is disabled. A StatefulSet names the claim it creates from a claim template
<template>-<statefulset>-<ordinal>. Call with (dict "root" $ "volume" "state").
*/}}
{{- define "recyclarr.claimName" -}}
{{- $values := index .root.Values.persistence .volume }}
{{- $fullname := include "recyclarr.fullname" .root }}
{{- if $values.enabled }}
{{- $created := ternary (printf "%s-%s-0" .volume $fullname) (printf "%s-%s" $fullname .volume) (eq .root.Values.controller.kind "StatefulSet") }}
{{- $values.existingClaim | default $created }}
{{- end }}
{{- end }}

{{/*
"true" when the chart creates the claim for one volume (state or data), or empty when the volume
uses an existingClaim or an emptyDir. Fails when dataSourceRef is set for a volume the chart does
not create a claim for, which would ignore it. Call with (dict "root" $ "volume" "state").
*/}}
{{- define "recyclarr.createsClaim" -}}
{{- $values := index .root.Values.persistence .volume }}
{{- $creates := and $values.enabled (not $values.existingClaim) }}
{{- if and $values.dataSourceRef (not $creates) }}
{{- fail (printf "persistence.%s.dataSourceRef needs a claim the chart creates: set enabled and unset existingClaim" .volume) }}
{{- end }}
{{- if $creates }}true{{ end }}
{{- end }}

{{/*
Spec of a claim the chart creates, shared by the standalone claims and the StatefulSet's claim
templates. Call with the volume's values.
*/}}
{{- define "recyclarr.claimSpec" -}}
accessModes:
  - {{ .accessMode }}
{{- with .storageClass }}
storageClassName: {{ . }}
{{- end }}
resources:
  requests:
    storage: {{ .size }}
{{- with .dataSourceRef }}
dataSourceRef:
  {{- toYaml . | nindent 2 }}
{{- end }}
{{- end }}

{{- define "recyclarr.statefulSet" -}}
{{- if eq .Values.controller.kind "StatefulSet" }}true{{ end }}
{{- end }}

{{- define "recyclarr.cronJob" -}}
{{- if eq .Values.controller.kind "CronJob" }}true{{ end }}
{{- end }}

{{/*
Fails rendering when a value needs the server, which a CronJob does not run: the API key,
sign-in, routes to the web UI, and metrics.
*/}}
{{- define "recyclarr.cronJobUnsupported" -}}
{{- $values := .Values }}
{{- $oidc := $values.auth.oidc }}
{{- $clientId := include "recyclarr.oidcClientId" . | fromYaml }}
{{- $set := dict
  "apiKey" (or $values.apiKey.existingSecret $values.apiKey.value)
  "auth.disabled" $values.auth.disabled
  "auth.sessionDays" $values.auth.sessionDays
  "auth.local" (or $values.auth.local.username $values.auth.local.password.existingSecret
    $values.auth.local.password.value)
  "auth.oidc" (or $oidc.issuer $clientId.existingSecret $clientId.value
    $oidc.clientSecret.existingSecret $oidc.clientSecret.value $oidc.redirectUrl
    $oidc.allowedSubject $oidc.allowedEmail $oidc.autoRedirect)
  "ingress" $values.ingress.enabled
  "httpRoute" $values.httpRoute.enabled
  "serviceMonitor" $values.serviceMonitor.enabled
  "prometheusRule" $values.prometheusRule.enabled
  "grafanaDashboard" $values.grafanaDashboard.enabled }}
{{- $unsupported := list }}
{{- range $name := keys $set | sortAlpha }}
{{- if index $set $name }}
{{- $unsupported = append $unsupported $name }}
{{- end }}
{{- end }}
{{- with $unsupported }}
{{- fail (printf "%s: %s. %s" "controller.kind CronJob runs no server, so it cannot use these settings"
  (join ", " .) "Remove them, or run the server with controller.kind Deployment") }}
{{- end }}
{{- end }}

{{/*
Pod template shared by every workload kind. The caller adds what only its kind needs: env (a YAML
env list placed first), secretFiles (from recyclarr.secretFiles), container (YAML fields for the
Recyclarr container), pod (YAML fields for the pod spec), and claimTemplates (volumes the workload
provides from claim templates instead of pod volumes). Call with (dict "root" $ "env" ...).
*/}}
{{- define "recyclarr.podTemplate" -}}
{{- $root := .root }}
{{- $values := $root.Values }}
{{- $configs := include "recyclarr.configMapName" (dict "root" $root "source" "configs") }}
{{- $includes := include "recyclarr.configMapName" (dict "root" $root "source" "includes") }}
{{- $settings := include "recyclarr.configMapName" (dict "root" $root "source" "settings") -}}
metadata:
  annotations:
    # Recyclarr reads config only at startup, so chart-managed changes roll the server pod.
    checksum/config: {{ include (print $root.Template.BasePath "/configmap.yaml") $root | sha256sum }}
    checksum/secret: {{ include (print $root.Template.BasePath "/secret.yaml") $root | sha256sum }}
    {{- with $values.podAnnotations }}
    {{- toYaml . | nindent 4 }}
    {{- end }}
  # Chart labels win so podLabels cannot break the selector match.
  labels:
    {{- merge (include "recyclarr.labels" $root | fromYaml) ($values.podLabels | default dict) | toYaml | nindent 4 }}
spec:
  {{- with .pod }}
  {{- . | trim | nindent 2 }}
  {{- end }}
  {{- with $values.imagePullSecrets }}
  imagePullSecrets:
    {{- toYaml . | nindent 4 }}
  {{- end }}
  serviceAccountName: {{ include "recyclarr.serviceAccountName" $root }}
  automountServiceAccountToken: {{ $values.serviceAccount.automount }}
  {{- with $values.priorityClassName }}
  priorityClassName: {{ . }}
  {{- end }}
  {{- with $values.schedulingGates }}
  schedulingGates:
    {{- toYaml . | nindent 4 }}
  {{- end }}
  {{- with $values.podSecurityContext }}
  securityContext:
    {{- toYaml . | nindent 4 }}
  {{- end }}
  {{- with $values.initContainers }}
  initContainers:
    {{- toYaml . | nindent 4 }}
  {{- end }}
  containers:
    - name: {{ $root.Chart.Name }}
      {{- with $values.securityContext }}
      securityContext:
        {{- toYaml . | nindent 8 }}
      {{- end }}
      image: {{ include "recyclarr.image" $root }}
      imagePullPolicy: {{ $values.image.pullPolicy }}
      # The image sets RECYCLARR_CONFIG_DIR=/config. Config files mount read-only under
      # /config. /config itself cannot be a read-only volume: the runtime must create the
      # nested mount points in it.
      env:
        {{- with .env }}
        {{- . | trim | nindent 8 }}
        {{- end }}
        {{- range .secretFiles }}
        - name: {{ .variable }}
          value: /secrets/{{ .file }}
        {{- end }}
        - name: RECYCLARR_DATA_DIR
          value: /data
        - name: RECYCLARR_STATE_DIR
          value: /state
        {{- with include "recyclarr.authEnv" $root }}
        {{- . | nindent 8 }}
        {{- end }}
        {{- with include "recyclarr.env" $root }}
        {{- . | nindent 8 }}
        {{- end }}
      {{- with $values.envFrom }}
      envFrom:
        {{- toYaml . | nindent 8 }}
      {{- end }}
      {{- with .container }}
      {{- . | trim | nindent 6 }}
      {{- end }}
      {{- with $values.resources }}
      resources:
        {{- toYaml . | nindent 8 }}
      {{- end }}
      volumeMounts:
        {{- if .secretFiles }}
        - name: secrets
          mountPath: /secrets
          readOnly: true
        {{- end }}
        - name: data
          mountPath: /data
        - name: state
          mountPath: /state
        - name: tmp
          mountPath: /tmp
        {{- if $configs }}
        - name: configs
          mountPath: /config/configs
          readOnly: true
        {{- end }}
        {{- if $includes }}
        - name: includes
          mountPath: /config/includes
          readOnly: true
        {{- end }}
        {{- if $settings }}
        - name: settings
          mountPath: /config/settings.yml
          subPath: settings.yml
          readOnly: true
        {{- end }}
        {{- with $values.extraVolumeMounts }}
        {{- toYaml . | nindent 8 }}
        {{- end }}
    {{- with $values.extraContainers }}
    {{- toYaml . | nindent 4 }}
    {{- end }}
  volumes:
    {{- with .secretFiles }}
    # A projected volume puts every secret, from any number of Secrets, under one mount.
    - name: secrets
      projected:
        sources:
          {{- range . }}
          - secret:
              name: {{ .secret }}
              items:
                - key: {{ .key }}
                  path: {{ .file }}
          {{- end }}
    {{- end }}
    {{- range $volume := list "data" "state" }}
    {{- if not (has $volume $.claimTemplates) }}
    - name: {{ $volume }}
      {{- include "recyclarr.volumeSource" (dict "root" $root "volume" $volume) | trim | nindent 6 }}
    {{- end }}
    {{- end }}
    - name: tmp
      emptyDir: {}
    {{- if $configs }}
    - name: configs
      configMap:
        name: {{ $configs }}
    {{- end }}
    {{- if $includes }}
    - name: includes
      configMap:
        name: {{ $includes }}
    {{- end }}
    {{- if $settings }}
    - name: settings
      configMap:
        name: {{ $settings }}
    {{- end }}
    {{- with $values.extraVolumes }}
    {{- toYaml . | nindent 4 }}
    {{- end }}
  {{- with $values.nodeSelector }}
  nodeSelector:
    {{- toYaml . | nindent 4 }}
  {{- end }}
  {{- with $values.affinity }}
  affinity:
    {{- toYaml . | nindent 4 }}
  {{- end }}
  {{- with $values.tolerations }}
  tolerations:
    {{- toYaml . | nindent 4 }}
  {{- end }}
{{- end }}

{{/*
Volume source for one volume (state or data): its claim, or an emptyDir when persistence is
disabled. Fails when state and data name the same claim; both would mount its root, and the
server's lock on each directory would collide. Call with (dict "root" $ "volume" "state").
*/}}
{{- define "recyclarr.volumeSource" -}}
{{- $claim := include "recyclarr.claimName" . }}
{{- $other := include "recyclarr.claimName" (dict "root" .root "volume" (ternary "data" "state" (eq .volume "state"))) }}
{{- if and $claim (eq $claim $other) }}
{{- fail "persistence.state and persistence.data cannot use the same claim" }}
{{- end }}
{{- if $claim }}
persistentVolumeClaim:
  claimName: {{ $claim }}
{{- else }}
{{- $emptyDir := (index .root.Values.persistence .volume).emptyDir }}
{{- if or $emptyDir.sizeLimit $emptyDir.medium }}
emptyDir:
  {{- with $emptyDir.sizeLimit }}
  sizeLimit: {{ . }}
  {{- end }}
  {{- with $emptyDir.medium }}
  medium: {{ . }}
  {{- end }}
{{- else }}
emptyDir: {}
{{- end }}
{{- end }}
{{- end }}
