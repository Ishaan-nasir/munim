# Multi-stage non-root Cloud Run container for Munim (Web UI + Express API)
FROM node:22-slim AS web-builder
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:22-slim AS server-builder
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci
COPY server/ ./
RUN npm run build

FROM node:22-slim AS runtime
WORKDIR /app/server
ENV NODE_ENV=production
ENV PORT=8080

COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=server-builder /app/server/dist ./dist
COPY --from=web-builder /app/web/dist /app/web/dist
COPY samples/ /app/samples/

RUN chown -R node:node /app
USER node

EXPOSE 8080
CMD ["node", "dist/index.js"]
