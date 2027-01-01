#!/usr/bin/env bash
# Runs every end-to-end flow against a running server (BASE defaults to http://127.0.0.1:3100) and a migrated database.
# Flows make their own companies, so JOBS of them run side by side (default 3). Flows that fire the daily scheduler, which
# acts on every company at once, or that need the one fake DNS server, run one after another at the end. Pass flow numbers to run only those: run-all.sh 05 18
cd "$(dirname "$0")"
out=$(mktemp -d); JOBS=${JOBS:-3}
all=([0-9]*.mjs); [ $# -gt 0 ] && { all=(); for n in "$@"; do all+=("$n"-*.mjs); done; }
one() { timeout 600 node "$1" >"$2/$1.log" 2>&1; echo $? >"$2/$1.rc"; }
export -f one
par=(); seq=()
for f in "${all[@]}"; do if grep -qE "api/cron/|startFakeDns" "$f"; then seq+=("$f"); else par+=("$f"); fi; done
[ ${#par[@]} -gt 0 ] && printf '%s\n' "${par[@]}" | xargs -P "$JOBS" -I{} bash -c 'one "$1" "$2"' _ {} "$out"
for f in "${seq[@]}"; do one "$f" "$out"; done
rc=0
for f in "${all[@]}"; do echo "== $f"; cat "$out/$f.log"; [ "$(cat "$out/$f.rc")" = 0 ] || rc=1; done
rm -rf "$out"; exit $rc
