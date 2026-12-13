#!/usr/bin/env bash
# Starts the BARBERFLOW demo (API :4000, worker, website :3000) in the background. Safe to re-run:
# processes started by a previous run are stopped first (PID files in /tmp). Logs: /tmp/barberflow-*.log
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(pwd)"

# In Codespaces the site is opened at https://<codespace>-3000.<forwarding domain>. The API only
# accepts state-changing requests from that origin (CSRF check), so tell it the real address.
if [ -n "${CODESPACE_NAME:-}" ] && [ -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]; then
  export WEB_ORIGIN="https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
  export NEXT_PUBLIC_APP_URL="$WEB_ORIGIN"
fi

if [ ! -f apps/web/.next/BUILD_ID ] || [ ! -f apps/api/dist/main.js ]; then
  echo "Сборки нет — сначала выполните: bash scripts/codespace-setup.sh" >&2
  exit 1
fi

port_open() { (exec 3<>"/dev/tcp/localhost/$1") 2>/dev/null; }

# Stop what a previous run started.
for name in api worker web; do
  pidfile="/tmp/barberflow-$name.pid"
  if [ -f "$pidfile" ]; then
    kill "$(cat "$pidfile")" 2>/dev/null || true
    rm -f "$pidfile"
  fi
done
for i in $(seq 1 30); do
  port_open 3000 || port_open 4000 || break
  sleep 0.5
done
if port_open 3000 || port_open 4000; then
  echo "Порт 3000 или 4000 занят другим процессом. Остановите его и запустите скрипт снова." >&2
  exit 1
fi

# Each process is started directly (exec), detached from this script's output, and its PID recorded.
# Values already in the environment (WEB_ORIGIN above) win over .env.
start() { # name dir command...
  local name="$1" dir="$2"; shift 2
  (cd "$ROOT/$dir" && exec "$@" > "/tmp/barberflow-$name.log" 2>&1 < /dev/null) &
  echo $! > "/tmp/barberflow-$name.pid"
}
start api apps/api node --env-file=../../.env dist/main.js
start worker apps/worker node --env-file=../../.env dist/index.js
start web apps/web "$ROOT/apps/web/node_modules/.bin/next" start --port 3000

for i in $(seq 1 60); do
  if curl -fs -o /dev/null http://localhost:3000/ && curl -fs -o /dev/null http://localhost:4000/health; then
    echo
    echo "✅ BARBERFLOW запущен: ${WEB_ORIGIN:-http://localhost:3000}"
    echo "   Вход для сотрудников: /login, пароль barberflow-demo"
    echo "   Владелец +998 90 000 00 02 · Барбер +998 90 000 00 03 · Админ +998 90 000 00 01"
    exit 0
  fi
  sleep 2
done
echo "Не удалось запустить. Логи: /tmp/barberflow-api.log /tmp/barberflow-web.log" >&2
exit 1
