FROM node:24.24.0-bookworm-slim AS base
WORKDIR /opt/rihal
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./

FROM base AS build
RUN npm ci --no-audit --no-fund
COPY next.config.mjs tsconfig.json shared.ts ./
COPY app ./app
COPY public ./public
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM base AS runtime
ENV NODE_ENV=production RIHAL_HOME=/config RIHAL_BIND_HOST=0.0.0.0 PORT=3418
COPY --from=build /opt/rihal/node_modules ./node_modules
COPY --from=build /opt/rihal/out ./out
COPY tsconfig.json shared.ts ./
COPY server ./server
COPY scripts/db.mjs ./scripts/db.mjs
USER node
EXPOSE 3418
CMD ["node", "--import", "tsx", "server/main.ts"]
