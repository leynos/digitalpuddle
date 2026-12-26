#!/usr/bin/env bash
# Reject vacuous verification and any change to the checked-in proof.
set -euo pipefail
cd "$(dirname "$0")/.."
manifest=LemmaScript-files.txt
lsc=node_modules/.bin/lsc

fail() { printf 'prove: %s\n' "$*" >&2; exit 1; }

[[ -x $lsc && -f $manifest ]] || fail 'Install LemmaScript and restore the proof manifest'
if [[ ! -s $manifest && ${PROVE_ALLOW_EMPTY:-0} == 1 ]]; then
  echo 'No production proof yet (EP-M0 through EP-M5)'
  exit 0
fi

# lsc silently skips verification above 60 seconds. Disallow extra flags too.
mapfile -t entries < "$manifest"
[[ ${#entries[@]} == 1 && ${entries[0]} == 'src/openapi/path-template.ts 60' ]] ||
  fail 'Expected only src/openapi/path-template.ts with a 60 second limit'
[[ $(dafny --version) == 4.11.* ]] || fail 'Expected Dafny 4.11.x'

reject_pattern() {
  local pattern=$1
  shift
  if grep -zEl "$pattern" "$@"; then
    fail 'Forbidden proof assumption'
  else
    [[ $? == 1 ]] || fail 'Cannot inspect proof input'
  fi
}

reject_pattern '//[[:space:]]*@[[:space:]]*extern' src/openapi/path-template.ts
shopt -s globstar nullglob
proofs=(proofs/**/*.dfy)
(( ${#proofs[@]} )) || fail 'No Dafny proofs found'
reject_pattern '\bassume\b|\{[[:space:]]*:[[:space:]]*(axiom\b|verify[[:space:]]+false)' "${proofs[@]}"

# Regeneration also invokes Dafny, which resolves its bundled or installed Z3.
output=$("$lsc" regen --backend=dafny --time-limit=60 src/openapi/path-template.ts 2>&1) || { echo "$output" >&2; exit 1; }
echo "$output"
if ! git diff --quiet -- proofs || [[ -n $(git ls-files --others --exclude-standard -- proofs) ]]; then
  fail "Regeneration changed the proof tree"
fi
grep -Eq 'finished with [1-9][0-9]* verified, 0 errors' <<< "$output" ||
  fail 'No successful verification'
