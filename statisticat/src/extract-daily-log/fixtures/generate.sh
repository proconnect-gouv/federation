#!/bin/sh
# Regenerates expected.csv with the former shell pipeline (jq + Python),
# in the same Alpine image the legacy statisticat job ran on.
# legacy/ holds the scripts of that job, as they were in k8s-proconnect.
# Their output depends on the jq version: run them in this image only.
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
docker run --rm -v "$HERE:/fixtures" alpine:3.22.4 sh -c '
  set -eu
  apk add -q jq python3 >/dev/null
  jq --arg PLATFORM Internet -r -f /fixtures/legacy/convert_logs_to_csv.jq /fixtures/logs.ndjson > /tmp/temp.csv
  SALT=test-salt python3 /fixtures/legacy/hash_idp_sub.py /tmp/temp.csv /fixtures/expected.csv
'
