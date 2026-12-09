# syntax=docker/dockerfile:1
FROM node:22-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.2.2 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/tsconfig.json ./apps/api/
COPY apps/liff/package.json apps/liff/tsconfig.json apps/liff/vite.config.ts ./apps/liff/

RUN pnpm install --frozen-lockfile

COPY apps/api/src ./apps/api/src
COPY apps/liff/index.html ./apps/liff/index.html
COPY apps/liff/src ./apps/liff/src
COPY apps/liff/public ./apps/liff/public
COPY data ./data

ARG VITE_LIFF_ID=2012982178-tv5bKCY9
ENV VITE_LIFF_ID=${VITE_LIFF_ID}

RUN pnpm --filter @mutelive/liff build && pnpm --filter @mutelive/api build

FROM node:22-alpine AS runner
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.2.2 --activate
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4100

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/liff/package.json ./apps/liff/package.json

RUN pnpm install --frozen-lockfile --prod && mkdir -p /app/apps/api/logs

COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/liff/dist ./apps/liff/dist
COPY --from=builder /app/data ./data

EXPOSE 4100

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4100/api/health >/dev/null || exit 1

CMD ["node", "apps/api/dist/index.js"]
