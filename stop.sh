#!/usr/bin/env bash
set -eo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

stop_local_service() {
  local unit=$1 dir=$2 pid born
  if [ "$(systemctl --user show "$unit" --property=WorkingDirectory --value 2>/dev/null || true)" = "$SCRIPT_DIR/$dir" ]; then
    systemctl --user stop "$unit"
  fi
  if [ -f ".local-run/$unit.pid" ]; then
    read -r pid born < ".local-run/$unit.pid"
    if [[ $pid =~ ^[0-9]+$ && $born =~ ^[0-9]+$ ]] &&
      [ "$(readlink "/proc/$pid/cwd" || true)" = "$SCRIPT_DIR/$dir" ] &&
      [ "$(awk '{print $22}' "/proc/$pid/stat")" = "$born" ]; then
      kill -TERM "$pid"
    fi
  fi
}
stop_local_service upcareer-local-web frontend
stop_local_service upcareer-local-api backend
docker compose stop n8n pgadmin postgres
echo "Đã dừng các dịch vụ do dự án quản lý."
