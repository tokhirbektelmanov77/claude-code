#!/usr/bin/env bash
# One-time setup for the BARBERFLOW demo in GitHub Codespaces (also works on any Linux box with
# Node 22 and a PostgreSQL reachable at DATABASE_URL). Safe to re-run.
set -euo pipefail
cd "$(dirname "$0")/.."

log() { printf '\n\033[1;33m▶ %s\033[0m\n' "$*"; }

if [ ! -f .env ]; then
  log "Создаю .env из .env.example"
  cp .env.example .env
fi

log "Включаю pnpm"
if ! command -v pnpm >/dev/null 2>&1; then
  if [ "$(id -u)" = "0" ]; then corepack enable; else sudo corepack enable; fi
fi
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

log "Устанавливаю зависимости (несколько минут при первом запуске)"
pnpm install --frozen-lockfile

log "Жду базу данных"
DB_HOST=localhost
for i in $(seq 1 60); do
  if (exec 3<>"/dev/tcp/$DB_HOST/5432") 2>/dev/null; then break; fi
  sleep 2
  if [ "$i" = 60 ]; then echo "PostgreSQL не отвечает на $DB_HOST:5432" >&2; exit 1; fi
done

log "Собираю общие пакеты, создаю таблицы и демо-данные"
pnpm build:packages
pnpm db:migrate
pnpm db:seed

log "Собираю API, worker и сайт (рабочая сборка)"
pnpm --filter @barberflow/api build
pnpm --filter @barberflow/worker build
pnpm --filter @barberflow/web build

log "Готово. Сайт запускается командой: bash scripts/codespace-start.sh"
