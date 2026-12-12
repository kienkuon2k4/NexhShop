{{/* Image của một service: <registry>/<prefix><name>:<tag> */}}
{{- define "nextshop.image" -}}
{{- $ := index . 0 -}}{{- $name := index . 1 -}}
{{ $.Values.image.registry }}/{{ $.Values.image.prefix }}{{ $name }}:{{ $.Values.image.tag }}
{{- end -}}

{{/* Địa chỉ công khai của web, không có dấu / ở cuối. */}}
{{- define "nextshop.publicUrl" -}}
{{- if .Values.publicUrl -}}
{{ trimSuffix "/" .Values.publicUrl }}
{{- else -}}
{{ ternary "https" "http" .Values.ingress.tls.enabled }}://{{ .Values.ingress.host }}
{{- end -}}
{{- end -}}

{{- define "nextshop.labels" -}}
{{- $ := index . 0 -}}{{- $name := index . 1 -}}
app.kubernetes.io/name: {{ $name }}
app.kubernetes.io/part-of: nextshop
app.kubernetes.io/instance: {{ $.Release.Name }}
app.kubernetes.io/version: {{ $.Values.image.tag | quote }}
helm.sh/chart: {{ $.Chart.Name }}-{{ $.Chart.Version }}
{{- end -}}

{{- define "nextshop.selector" -}}
{{- $ := index . 0 -}}{{- $name := index . 1 -}}
app.kubernetes.io/name: {{ $name }}
app.kubernetes.io/instance: {{ $.Release.Name }}
{{- end -}}

{{/* Biến môi trường của một service: chung + riêng (render qua tpl) + khóa từ Secret. */}}
{{- define "nextshop.env" -}}
{{- $ := index . 0 -}}{{- $svc := index . 1 -}}
{{- $env := merge (deepCopy ($svc.env | default dict)) (deepCopy $.Values.common.env) -}}
{{- range $key := keys $env | sortAlpha }}
- name: {{ $key }}
  value: {{ tpl (toString (index $env $key)) $ | quote }}
{{- end }}
{{- range $key := concat $.Values.common.secretEnv ($svc.secretEnv | default list) }}
- name: {{ $key }}
  valueFrom:
    secretKeyRef: { name: {{ $.Values.secretName }}, key: {{ $key }} }
{{- end }}
{{- range $key := $svc.optionalSecretEnv | default list }}
- name: {{ $key }}
  valueFrom:
    secretKeyRef: { name: {{ $.Values.secretName }}, key: {{ $key }}, optional: true }
{{- end }}
{{- end -}}
