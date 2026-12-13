#!/usr/bin/env bash
set -euo pipefail

cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

if [[ $(git branch --show-current) != main ]]; then
  printf '%s\n' 'Переключите рабочую копию на main перед обновлением.' >&2
  exit 1
fi

if [[ -n $(git status --porcelain --untracked-files=no) ]]; then
  printf '%s\n' 'В рабочей копии есть несохранённые изменения в файлах Git.' >&2
  exit 1
fi

git pull --ff-only origin main
if [[ $(git rev-parse HEAD) != "$(git rev-parse FETCH_HEAD)" ]]; then
  printf '%s\n' 'В локальной main есть коммиты, которых нет в origin/main.' >&2
  exit 1
fi

cd btt-domain-logic-module/docker-compose
docker compose --env-file .env -f docker-compose.vps.yaml up -d --build --no-deps --wait app
