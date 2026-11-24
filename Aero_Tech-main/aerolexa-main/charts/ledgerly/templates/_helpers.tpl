{{/* Common names and labels (OPS-03). */}}
{{- define "ledgerly.name" -}}
{{- default .Chart.Name .Values.global.name | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "ledgerly.fullname" -}}
{{- if contains .Chart.Name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name (include "ledgerly.name" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "ledgerly.labels" -}}
app.kubernetes.io/name: {{ include "ledgerly.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
{{- end -}}

{{- define "ledgerly.selectorLabels" -}}
app.kubernetes.io/name: {{ include "ledgerly.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "ledgerly.image" -}}
{{- if .Values.image.digest -}}
{{- printf "%s@%s" .Values.image.repository .Values.image.digest -}}
{{- else -}}
{{- printf "%s:%s" .Values.image.repository (.Values.image.tag | default .Chart.AppVersion) -}}
{{- end -}}
{{- end -}}

{{- define "ledgerly.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (include "ledgerly.fullname" .) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "default" .Values.serviceAccount.name -}}
{{- end -}}
{{- end -}}

{{/* Environment shared by app, worker and migration job. */}}
{{- define "ledgerly.commonEnvFrom" -}}
- configMapRef:
    name: {{ include "ledgerly.fullname" . }}-config
{{- if or .Values.secrets.existingSecret .Values.secrets.create }}
- secretRef:
    name: {{ .Values.secrets.existingSecret | default (printf "%s-secrets" (include "ledgerly.fullname" .)) }}
{{- end }}
{{- end -}}

{{- define "ledgerly.podSecurityContext" -}}
{{- toYaml .Values.podSecurityContext -}}
{{- end -}}

{{- define "ledgerly.containerSecurityContext" -}}
{{- toYaml .Values.securityContext -}}
{{- end -}}
