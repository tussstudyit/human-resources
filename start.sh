#!/usr/bin/env bash
set -eo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if ! command -v node >/dev/null 2>&1; then
  export NVM_DIR="$HOME/.nvm"
  [ ! -s "$NVM_DIR/nvm.sh" ] || . "$NVM_DIR/nvm.sh"
fi
command -v node >/dev/null || { echo "Node.js is required" >&2; exit 1; }
cd "$SCRIPT_DIR"
n8n_port=$(docker compose config --format json | node -p 'JSON.parse(require("fs").readFileSync(0,"utf8")).services.n8n.environment.N8N_PORT')
docker compose up -d postgres pgadmin n8n
start_local_service() {
  local unit=$1 dir=$2 url=$3 build=$4
  shift 4
  if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then
    if [ ! -f "$dir/$build" ] || [ -n "$(find "$dir/src" -type f -newer "$dir/$build" -print -quit)" ]; then
      echo "$dir đang chạy. Hãy dừng và khởi động lại để cập nhật bản dựng." >&2
    fi
    return 0
  fi
  (
    cd "$dir"
    if [ ! -f "$build" ] || [ -n "$(find src -type f -newer "$build" -print -quit)" ]; then
      if [ "$dir" = frontend ]; then npm run build -- --webpack; else npm run build; fi
    fi
    if command -v systemd-run >/dev/null && systemctl --user show-environment >/dev/null 2>&1; then
      systemd-run --user --collect --unit="$unit" --working-directory="$PWD" "$(command -v node)" "$@"
    else
      mkdir -p "$SCRIPT_DIR/.local-run"
      nohup node "$@" > "$SCRIPT_DIR/$dir.log" 2>&1 </dev/null &
      local pid=$!
      echo "$pid $(awk '{print $22}' "/proc/$pid/stat")" > "$SCRIPT_DIR/.local-run/$unit.pid"
    fi
  )
}
start_local_service upcareer-local-api backend http://localhost:3001/ dist/main.js --env-file=.env dist/main.js
start_local_service upcareer-local-web frontend http://localhost:3000/careers .next/BUILD_ID node_modules/next/dist/bin/next start -p 3000
for url in http://localhost:3001/ http://localhost:3000/careers "http://127.0.0.1:$n8n_port/healthz/readiness"; do
  ready=false
  for attempt in {1..60}; do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then ready=true; break; fi
    sleep 1
  done
  [ "$ready" = true ] || { echo "Service not ready: $url. Check project logs." >&2; exit 1; }
done
printf '%s\n' 'Frontend: http://localhost:3000' 'Backend: http://localhost:3001' "n8n: http://localhost:$n8n_port" 'pgAdmin: http://localhost:5050'
