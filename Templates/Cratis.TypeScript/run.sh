#!/usr/bin/env bash
# Copyright (c) Cratis. All rights reserved.
# Licensed under the MIT license. See LICENSE file in the project root for full license information.

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

command -v docker >/dev/null || { echo "Docker with Compose is required."; exit 2; }
command -v npm >/dev/null || { echo "Node.js ^22.19.0 or >=24 (not 23) and npm are required."; exit 2; }

trap 'docker compose down' EXIT
npm install
docker compose up -d
npm run dev
