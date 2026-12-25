FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json client/package.json
COPY server/package.json server/package.json
RUN npm ci
COPY client client
ARG VITE_API_URL
ARG VITE_WS_URL
ENV VITE_API_URL=${VITE_API_URL} VITE_WS_URL=${VITE_WS_URL} VITE_REQUIRE_SECURE_ORIGINS=true
RUN npm run build -w @krikbuzz/client

FROM caddy:2-alpine
COPY deploy/frontend.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/client/dist /srv
EXPOSE 8080
