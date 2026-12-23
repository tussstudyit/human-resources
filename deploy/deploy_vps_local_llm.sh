#!/usr/bin/env bash
# Script triển khai toàn bộ hệ thống UpCareer (Local LLM + LangChain KB + Semi-Auto n8n) lên VPS mới
# Cách dùng sau khi đăng ký lại VPS: ./deploy/deploy_vps_local_llm.sh root@<IP_VPS_MOI>
set -euo pipefail

TARGET="${1:-}"
if [ -z "$TARGET" ]; then
  echo "Cách dùng: $0 root@<IP_VPS_MOI>"
  exit 1
fi

echo "🚀 Đồng bộ mã nguồn mới nhất lên $TARGET:/root/human-resources ..."
ssh "$TARGET" "mkdir -p /root/human-resources"
rsync -az --exclude 'node_modules' --exclude '.next' --exclude '.git' ./ "$TARGET:/root/human-resources/"

ssh "$TARGET" << 'REMOTE_SCRIPT'
set -euo pipefail
cd /root/human-resources

# Cài đặt Ollama trên VPS (CPU/GPU tự nhận diện) và tải model nhẹ qwen2.5:3b + nomic-embed-text
if ! command -v ollama >/dev/null 2>&1; then
  curl -fsSL https://ollama.com/install.sh | sh
fi
systemctl enable --now ollama || (nohup env OLLAMA_HOST=0.0.0.0:11434 ollama serve >/var/log/ollama.log 2>&1 &)
sleep 3
ollama pull nomic-embed-text
ollama pull qwen2.5:3b

# Khởi chạy Docker Production (PostgreSQL + pgAdmin + n8n an toàn qua 127.0.0.1)
docker compose -f docker-compose.prod.yml up -d postgres pgadmin n8n

# Build & Migrate Backend
cd /root/human-resources/backend
npm ci
npx prisma migrate deploy
npx prisma generate
npm run build

# Build Frontend
cd /root/human-resources/frontend
npm ci
npm run build

# Khởi động qua PM2
pm2 delete hr-backend hr-frontend 2>/dev/null || true
cd /root/human-resources/backend && pm2 start dist/main.js --name hr-backend --node-args="--env-file=.env"
cd /root/human-resources/frontend && pm2 start npm --name hr-frontend -- run start -- -p 3000
pm2 save
echo "✅ Đã triển khai hoàn tất UpCareer Local LLM + LangChain RAG lên VPS!"
REMOTE_SCRIPT
