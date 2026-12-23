#!/usr/bin/env bash
set -eo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
echo "🛑 Đang tắt toàn bộ hệ thống UpCareer Human Resources..."

# 1. Tắt Frontend (Port 3000), Backend (Port 3001) & Ollama Local LLM (Port 11434)
pkill -f "[d]ist/main.js" 2>/dev/null || true
pkill -f "[n]ext-server" 2>/dev/null || true
pkill -f "next start -p 3000" 2>/dev/null || true
pkill -f "[o]llama serve" 2>/dev/null || true

# 2. Tắt cụm Docker của dự án UpCareer (PostgreSQL 5432, pgAdmin 5050, HR n8n 5679)
cd "$SCRIPT_DIR"
docker compose down

printf '%s\n' \
  "✅ Đã tắt an toàn toàn bộ dịch vụ của dự án UpCareer:" \
  "   - Frontend Web:      http://localhost:3000 (Stopped)" \
  "   - Backend API:       http://localhost:3001 (Stopped)" \
  "   - Ollama Local LLM:  http://localhost:11434 (Stopped)" \
  "   - HR n8n Workflows:  http://localhost:5679/home/workflows (Stopped)" \
  "   - pgAdmin Database:  http://localhost:5050 (Stopped)"
