#!/usr/bin/env bash
set -euo pipefail

cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

git pull --ff-only origin main

cd btt-domain-logic-module/docker-compose
docker compose --env-file .env -f docker-compose.vps.yaml up -d --build --no-deps --wait app
