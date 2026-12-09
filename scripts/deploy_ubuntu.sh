#!/usr/bin/env bash
set -euo pipefail

REMOTE_HOST="${MUTELIVE_UBUNTU_HOST:-bosscatdog@192.168.2.109}"
REMOTE_DIR="/home/bosscatdog/mutelive"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "[deploy] Syncing MuteLive source to ${REMOTE_HOST}:${REMOTE_DIR}/app ..."
rsync -avz --delete \
  --exclude='.env' \
  --exclude='.env.*' \
  --exclude='node_modules' \
  --exclude='.git' \
  --exclude='.DS_Store' \
  --exclude='apps/api/logs' \
  --exclude='apps/api/uploads' \
  --exclude='apps/api/dist' \
  --exclude='apps/liff/dist' \
  --exclude='*.log' \
  --exclude='*.key' \
  --exclude='*.pem' \
  --exclude='*.sqlite' \
  --exclude='*.db' \
  --exclude='.relay' \
  "${REPO_ROOT}/" "${REMOTE_HOST}:${REMOTE_DIR}/app/"

echo "[deploy] Ensuring ${REMOTE_DIR}/uploads/palms and writing ${REMOTE_DIR}/docker-compose.yml (isolated mutelive-net) ..."
ssh -o StrictHostKeyChecking=no "${REMOTE_HOST}" "mkdir -p ${REMOTE_DIR}/uploads/palms && cat > ${REMOTE_DIR}/docker-compose.yml" <<'YAML'
name: mutelive

services:
  postgres:
    image: postgres:16-alpine
    container_name: mutelive-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-mutelive}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-mutelive_local_dev}
      POSTGRES_DB: ${POSTGRES_DB:-mutelive}
      TZ: Asia/Bangkok
    ports:
      - "127.0.0.1:5433:5432"
    volumes:
      - mutelive_pgdata:/var/lib/postgresql/data
    networks:
      - mutelive-net
    mem_limit: 256m
    cpus: 0.5
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-mutelive} -d ${POSTGRES_DB:-mutelive}"]
      interval: 10s
      timeout: 5s
      retries: 5

  api:
    build:
      context: ./app
      dockerfile: Dockerfile
      args:
        VITE_LIFF_ID: ${VITE_LIFF_ID:-2012982178-tv5bKCY9}
    image: mutelive-api:latest
    container_name: mutelive-api
    restart: unless-stopped
    env_file:
      - .env
    environment:
      HOST: 0.0.0.0
      PORT: 4100
      TZ: Asia/Bangkok
      DATABASE_URL: postgresql://${POSTGRES_USER:-mutelive}:${POSTGRES_PASSWORD:-mutelive_local_dev}@postgres:5432/${POSTGRES_DB:-mutelive}
      ADMIN_LINE_USER_IDS: ${ADMIN_LINE_USER_IDS:-U47cdd3810fc8ec76ddbacf5c50320820}
    ports:
      - "127.0.0.1:4100:4100"
    volumes:
      - ./logs:/app/apps/api/logs
      - ./uploads:/app/apps/api/uploads
    depends_on:
      postgres:
        condition: service_healthy
    networks:
      - mutelive-net
    mem_limit: 512m
    cpus: 0.75
YAML

if ssh -o StrictHostKeyChecking=no "${REMOTE_HOST}" "test -f ${REMOTE_DIR}/cloudflared.env"; then
  ssh -o StrictHostKeyChecking=no "${REMOTE_HOST}" "cat >> ${REMOTE_DIR}/docker-compose.yml" <<'YAML'

  cloudflared:
    image: cloudflare/cloudflared:latest
    container_name: mutelive-cloudflared
    restart: unless-stopped
    command: tunnel --no-autoupdate run
    env_file:
      - cloudflared.env
    depends_on:
      - api
    networks:
      - mutelive-net
    mem_limit: 128m
    cpus: 0.25
YAML
fi

ssh -o StrictHostKeyChecking=no "${REMOTE_HOST}" "cat >> ${REMOTE_DIR}/docker-compose.yml" <<'YAML'

networks:
  mutelive-net:
    name: mutelive-net
    driver: bridge

volumes:
  mutelive_pgdata:
    name: mutelive_pgdata
YAML

if ssh -o StrictHostKeyChecking=no "${REMOTE_HOST}" "test -f ${REMOTE_DIR}/.env"; then
  echo "[deploy] Found ${REMOTE_DIR}/.env — building & recreating mutelive-api container ..."
  ssh -o StrictHostKeyChecking=no "${REMOTE_HOST}" "cd ${REMOTE_DIR} && docker compose up -d --no-deps --build --force-recreate api"
  if ssh -o StrictHostKeyChecking=no "${REMOTE_HOST}" "test -f ${REMOTE_DIR}/cloudflared.env"; then
    echo "[deploy] Found ${REMOTE_DIR}/cloudflared.env — starting mutelive-cloudflared ..."
    ssh -o StrictHostKeyChecking=no "${REMOTE_HOST}" "cd ${REMOTE_DIR} && docker compose up -d --no-deps cloudflared"
  fi
  ssh -o StrictHostKeyChecking=no "${REMOTE_HOST}" "curl -fsS --retry 6 --retry-all-errors --retry-delay 2 http://127.0.0.1:4100/api/health && echo ''"
else
  echo "[deploy] Building mutelive-api Docker image on ${REMOTE_HOST} ..."
  ssh -o StrictHostKeyChecking=no "${REMOTE_HOST}" "cd ${REMOTE_DIR} && docker build -t mutelive-api:latest ./app"
  echo ""
  echo "[deploy] Image mutelive-api:latest built successfully!"
  echo "[deploy] ${REMOTE_DIR}/.env is not present yet. Copy .env securely and start the container:"
  echo "  scp .env ${REMOTE_HOST}:${REMOTE_DIR}/.env && ssh ${REMOTE_HOST} 'cd ${REMOTE_DIR} && docker compose up -d api'"
fi
