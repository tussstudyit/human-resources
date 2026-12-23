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
rsync -az \
  --exclude 'node_modules' --exclude '.next' --exclude '.git' \
  --exclude '.env' --exclude '*.env' --exclude '.env.local' --exclude '*.env.local' \
  --exclude 'training/output/' --exclude 'training/.venv/' \
  --exclude 'unsloth_compiled_cache/' --exclude '__pycache__/' \
  ./ "$TARGET:/root/human-resources/"

ssh "$TARGET" << 'REMOTE_SCRIPT'
set -euo pipefail
cd /root/human-resources

if [ ! -s backend/.env ]; then
  echo "Thiếu backend/.env trên VPS; hãy cấu hình secrets tại server trước khi deploy." >&2
  exit 1
fi

# Eco 3 has 4 GB RAM. Add an idempotent 4 GB swapfile for Node builds and memory spikes.
if [ ! -f /swapfile ]; then
  fallocate -l 4G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=4096 status=progress
  chmod 600 /swapfile
  mkswap /swapfile
fi
if ! swapon --show=NAME --noheadings | grep -Fxq /swapfile; then
  swapon /swapfile
fi
grep -q '^/swapfile none swap sw 0 0$' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab

# Cloud VPS Eco 3: 2 vCPU / 4 GB RAM / 50 GB SSD, CPU-only.
# Dùng model 1.5B và chỉ chạy một model / một request song song để giới hạn RAM.
if ! command -v ollama >/dev/null 2>&1; then
  curl -fsSL https://ollama.com/install.sh | sh
fi

# Bind riêng lên Docker bridge gateway để Backend trên host và n8n trong Docker gọi được,
# nhưng không listen trên IP public của VPS.
OLLAMA_BIND_ADDR="$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}')"
if [ -z "$OLLAMA_BIND_ADDR" ]; then
  echo "Không tìm được Docker bridge gateway để bind Ollama an toàn." >&2
  exit 1
fi
mkdir -p /etc/systemd/system/ollama.service.d
cat > /etc/systemd/system/ollama.service.d/override.conf <<OLLAMA_ENV
[Service]
Environment="OLLAMA_HOST=${OLLAMA_BIND_ADDR}:11434"
Environment="OLLAMA_NUM_PARALLEL=1"
Environment="OLLAMA_MAX_LOADED_MODELS=1"
Environment="OLLAMA_KEEP_ALIVE=5m"
OLLAMA_ENV
systemctl daemon-reload
if systemctl enable ollama >/dev/null 2>&1; then
  systemctl restart ollama || systemctl start ollama
else
  nohup env OLLAMA_HOST="$OLLAMA_BIND_ADDR:11434" OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 OLLAMA_KEEP_ALIVE=5m ollama serve >/var/log/ollama.log 2>&1 &
fi
sleep 3
ollama pull nomic-embed-text
ollama pull qwen2.5:1.5b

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
cd /root/human-resources/backend
set_env() {
  local key="$1" value="$2"
  if grep -q "^${key}=" .env; then
    sed -i "s|^${key}=.*|${key}=${value}|" .env
  else
    printf '%s=%s\n' "$key" "$value" >> .env
  fi
}
set_env OLLAMA_BASE_URL "http://${OLLAMA_BIND_ADDR}:11434"
set_env OLLAMA_LLM_MODEL '"qwen2.5:1.5b"'
set_env OLLAMA_EMBED_MODEL '"nomic-embed-text"'
cd /root/human-resources/backend && pm2 start dist/main.js --name hr-backend --node-args="--env-file=.env"
cd /root/human-resources/frontend && pm2 start npm --name hr-frontend -- run start -- -p 3000
pm2 save
echo "✅ Đã triển khai hoàn tất UpCareer Local LLM + LangChain RAG lên VPS!"
REMOTE_SCRIPT
