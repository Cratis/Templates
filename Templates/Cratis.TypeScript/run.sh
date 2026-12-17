#!/usr/bin/env bash
# Copyright (c) Cratis. All rights reserved.
# Licensed under the MIT license. See LICENSE file in the project root for full license information.

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

command -v docker >/dev/null || { echo "Docker with Compose is required."; exit 2; }
command -v corepack >/dev/null || { echo "Node.js ^22.19.0 or >=24 (not 23) and Corepack are required (npm install -g corepack)."; exit 2; }

# Corepack runs the Yarn release package.json declares; .yarnrc.yml keeps Yarn's one-day package age gate for everything but @cratis/*.
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
trap 'docker compose down' EXIT
corepack yarn install
docker compose up -d
corepack yarn dev
