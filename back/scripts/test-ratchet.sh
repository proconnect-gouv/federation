#!/usr/bin/env bash
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

specs=(-- 'back/*.spec.ts' ':(exclude)**/node_modules/**')

grep_files() {
  local ref=$1
  shift
  git grep -l "$@" "$ref" "${specs[@]}" || true
}

count() {
  local ref=$1
  echo "$(grep_files "$ref" -F -e 'jest.mock(' | wc -l) specs calling jest.mock("
  echo "$(grep_files "$ref" -F -e 'jest.fn' -e 'jest.spyOn' | wc -l) specs calling jest.fn or jest.spyOn"
  echo "$(grep_files "$ref" -F -e 'createTestingModule' | { grep -v 'e2e\.spec\.ts$' || true; } | wc -l) unit specs building a Nest TestingModule"
  echo "$(git ls-tree -r --name-only "$ref" -- back | { grep -E '\.e2e\.spec\.ts$' || true; } | { grep -v -e '/node_modules/' -e '^back/test/integration/' || true; } | wc -l) e2e specs outside back/test/integration"
  echo "$(grep_files "$ref" -F -e 'expect(' | { grep 'e2e\.spec\.ts$' || true; } | wc -l) e2e specs asserting with expect("
}

if [[ ${1:-} == --compare ]]; then
  base=${2:?usage: $0 --compare <base-ref> [head-ref]}
  head=${3:-HEAD}
  base_counts=$(count "$base")
  head_counts=$(count "$head")
  awk '
    NR == FNR { b[FNR] = $1; next }
    {
      h = $1; name = $0; sub(/^[0-9]+ /, "", name)
      print name ": " b[FNR] " -> " h
      if (h + 0 > b[FNR] + 0) { print "  increased: " name; failed = 1 }
    }
    END { exit failed }' <(echo "$base_counts") <(echo "$head_counts")
else
  count "${1:-HEAD}"
fi
