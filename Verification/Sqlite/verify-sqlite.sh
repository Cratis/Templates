#!/usr/bin/env bash
# Copyright (c) Cratis. All rights reserved.
# Licensed under the MIT license. See LICENSE file in the project root for full license information.
#
# Only Chronicle may open the SQLite files (Cratis/Templates#148). Checks both SQLite scaffolds, and runs
# the Cratis one against its compose file: empty, registered, then read back after a restart.
#
#   verify-sqlite.sh <cratis scaffold> <cratis-aspire scaffold>
#
# The cratis scaffold must be built in Release. Needs Docker, curl, jq and the ports of its compose file.
set -euo pipefail

web=$(cd "$1" && pwd)
aspire=$(cd "$2" && pwd)
name=$(basename "$web")
url=http://127.0.0.1:${APP_PORT:-5080}
project=verify-sqlite-$$
app=""

fail() { echo "::error::$*"; exit 1; }

# No host path may reach /data, and nothing but Chronicle may have a connection to the files.
grep -qE '^ +- chronicle-data:/data$' "$web/docker-compose.yml" || fail "$name: /data is not on the named volume"
[[ $(grep -cE ':/data$' "$web/docker-compose.yml") == 1 ]] || fail "$name: something else is mounted on /data"
composition=$(find "$aspire" -path '*.Composition/Program.cs')
grep -q 'WithVolume(.*"/data")' "$composition" || fail "Aspire: /data is not on a volume"
if grep -nE 'WithBindMount|ConnectionStrings__' "$composition"; then fail "Aspire: the app host shares the SQLite files"; fi
if grep -rnE --include='*.csproj' --include='appsettings*.json' 'EntityFrameworkCore|ConnectionStrings' "$web" "$aspire" \
    --exclude-dir=bin --exclude-dir=obj; then fail "an application can open the SQLite files"; fi

compose() { docker compose --project-directory "$web" -p "$project" "$@"; }
stop_app() { if [[ -n $app ]]; then kill "$app" 2>/dev/null || true; wait "$app" 2>/dev/null || true; app=""; fi; }
cleanup() {
    local status=$?
    stop_app
    if [[ $status != 0 ]]; then cat "$web/verify-sqlite.log" 2>/dev/null || true; compose logs --tail 100 chronicle || true; fi
    compose down -v >/dev/null 2>&1 || true
}
trap cleanup EXIT

# Runs the command every two seconds until it succeeds.
eventually() {
    for _ in $(seq 1 90); do "$@" && return; sleep 2; done
    fail "timed out: $*"
}
healthy() { [[ $(curl -sk -m 5 https://localhost:35000/health) == Healthy ]]; }
listings() { curl -sf -m 40 "$url$route?waitForFirstResult=true" | jq -e "$1" >/dev/null; }
start_app() {
    (cd "$web" && ASPNETCORE_URLS=$url exec dotnet "bin/Release/net11.0/$name.dll" >>verify-sqlite.log 2>&1) &
    app=$!
    eventually curl -sf -m 5 -o /dev/null "$url/swagger/v1/swagger.json"
    route=$(curl -sf "$url/swagger/v1/swagger.json" | jq -r '[.paths | to_entries[] | select((.key | test("listing")) and .value.get) | .key][0]')
}

compose up -d chronicle
eventually healthy
start_app
eventually listings '.isSuccess and (.data | length == 0)'
curl -sf -m 60 -X POST "$url/api/some-module/some-feature/registration" -H 'Content-Type: application/json' \
    -d '{ "name": "persisted" }' | jq -e '.isSuccess' >/dev/null || fail "registration was not accepted"
eventually listings '.data | length == 1'

stop_app
compose restart chronicle
eventually healthy
start_app
eventually listings '.isSuccess and (.data | length == 1)'
echo "SQLite verification passed: empty, registered, read back after restarting Chronicle and the application"
