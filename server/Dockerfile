FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json client/package.json
COPY server/package.json server/package.json
RUN npm ci --omit=dev --workspace @krikbuzz/server --include-workspace-root=false

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=dependencies --chown=node:node /app/ /app/
COPY --chown=node:node server/package.json server/package.json
COPY --chown=node:node server/src server/src
COPY --chown=node:node server/scripts server/scripts
USER node
EXPOSE 4000
CMD ["node", "server/src/server.js"]
