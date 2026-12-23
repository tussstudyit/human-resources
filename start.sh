#!/usr/bin/env bash
set -eo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if ! command -v node >/dev/null 2>&1; then
  export NVM_DIR="$HOME/.nvm"
  [ ! -s "$NVM_DIR/nvm.sh" ] || . "$NVM_DIR/nvm.sh"
fi
command -v node >/dev/null || { echo "Node.js is required" >&2; exit 1; }
cd "$SCRIPT_DIR"

# 1. Start PostgreSQL, pgAdmin (5050) & HR n8n (5679)
docker compose up -d postgres pgadmin n8n

# 2. Start Self-Hosted Ollama LLM Server (11434) - Zero External AI Key
OLLAMA_BIN="$(command -v ollama || echo "$HOME/.local/bin/ollama")"
if ! curl -fsS --max-time 2 http://localhost:11434/api/tags >/dev/null 2>&1; then
  if [ -x "$OLLAMA_BIN" ]; then
    nohup env OLLAMA_HOST=0.0.0.0:11434 "$OLLAMA_BIN" serve > "$HOME/.local/ollama.log" 2>&1 < /dev/null &
  fi
fi

# 3. Start NestJS Backend (3001)
if ! curl -fsS --max-time 2 http://localhost:3001/ai/status >/dev/null 2>&1; then
  [ -f backend/dist/main.js ] || { echo "Run npm run build in backend first" >&2; exit 1; }
  (cd backend && nohup node --env-file=.env dist/main.js > "$SCRIPT_DIR/backend.log" 2>&1 < /dev/null &)
fi

# 4. Start Next.js Frontend (3000)
if ! curl -fsS --max-time 2 http://localhost:3000/careers >/dev/null 2>&1; then
  [ -f frontend/.next/BUILD_ID ] || { echo "Run npm run build in frontend first" >&2; exit 1; }
  (cd frontend && nohup npm run start -- -p 3000 > "$SCRIPT_DIR/frontend.log" 2>&1 < /dev/null &)
fi

for url in http://localhost:11434/api/tags http://localhost:3001/ai/status http://localhost:3000/careers http://localhost:5679/healthz http://localhost:5050/misc/ping; do
  ready=false
  for attempt in {1..20}; do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then ready=true; break; fi
    sleep 1
  done
  [ "$ready" = true ] || { echo "Service not ready: $url. Check project logs." >&2; exit 1; }
done

printf '%s\n' \
  'Frontend Web:      http://localhost:3000' \
  'Knowledge Base:    http://localhost:3000/knowledge-base' \
  'Backend API:       http://localhost:3001' \
  'Ollama Local LLM:  http://localhost:11434 (qwen2.5:3b + nomic-embed-text)' \
  'HR n8n Workflows:  http://localhost:5679/home/workflows' \
  'pgAdmin Database:  http://localhost:5050'
