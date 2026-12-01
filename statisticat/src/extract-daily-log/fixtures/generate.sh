#!/bin/sh
# Regenerates expected.csv with the former shell pipeline (jq 1.8 + Python),
# in the same Alpine image the legacy statisticat job ran on.
# Usage: ./generate.sh <path to k8s-proconnect/helm/statisticat/scripts>
set -eu
SCRIPTS="$(cd "$1" && pwd)"
HERE="$(cd "$(dirname "$0")" && pwd)"
docker run --rm -v "$SCRIPTS:/scripts:ro" -v "$HERE:/fixtures" alpine:3.22.4 sh -c '
  set -eu
  apk add -q jq python3 >/dev/null
  jq --arg PLATFORM Internet -r -f /scripts/convert_logs_to_csv.jq /fixtures/logs.ndjson > /tmp/temp.csv
  SALT=test-salt python3 /scripts/hash_idp_sub.py /tmp/temp.csv /fixtures/expected.csv
'
