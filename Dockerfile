# Build do frontend
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Runtime: Node + Chromium (para a sincronização com a fonte via Playwright)
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium fonts-liberation ca-certificates \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    BROWSER_PATH=/usr/bin/chromium \
    DATA_DIR=/var/data \
    PORT=10000 \
    TZ=America/Sao_Paulo
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY scripts ./scripts
COPY --from=build /app/web/dist ./web/dist
EXPOSE 10000
CMD ["node", "server/index.js"]
