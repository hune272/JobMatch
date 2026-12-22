# syntax=docker/dockerfile:1.7
# One file, three images (targets api, worker, web). Multi-arch: build with
#   docker buildx build --platform linux/amd64,linux/arm64 --target api .
ARG NODE_VERSION=24
ARG PNPM_VERSION=12.29.0

# ---------------------------------------------------------------------------------------------
# Build: runs on the machine's own architecture (no emulation): TypeScript and Vite output is the
# same for amd64 and arm64.
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-alpine AS build
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY e2e/package.json e2e/
RUN --mount=type=cache,id=pnpm-store,target=/repo/.data/pnpm-store \
    pnpm install --frozen-lockfile
COPY packages packages
COPY apps apps
# Empty: the web calls /api/v1 on its own origin (nginx proxies it to the API).
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}
RUN pnpm build && \
    tar --exclude=node_modules --exclude=./.data -cf /built.tar \
      package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc packages apps/api apps/worker e2e/package.json

# Production dependencies, on the target architecture (native modules such as the PDF canvas
# differ per CPU): pnpm deploy copies each app's dist, its prod dependencies and @jobmatch/shared.
FROM node:${NODE_VERSION}-alpine AS deploy
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /repo
RUN --mount=type=bind,from=build,source=/built.tar,target=/built.tar tar -xf /built.tar
RUN --mount=type=cache,id=pnpm-store,target=/repo/.data/pnpm-store \
    pnpm --filter @jobmatch/api deploy --prod /out/api && \
    pnpm --filter @jobmatch/worker deploy --prod /out/worker && \
    rm -rf /out/*/src /out/*/test /out/*/*.tsbuildinfo /out/*/tsconfig*.json

# ---------------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS node-runtime
ENV NODE_ENV=production
RUN apk add --no-cache tini wget
WORKDIR /app
USER node
ENTRYPOINT ["/sbin/tini", "--"]

FROM node-runtime AS api
COPY --from=deploy --chown=node:node /out/api ./
ENV API_PORT=3000 UPLOADS_DIR=/data/uploads
USER root
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health >/dev/null || exit 1
CMD ["node", "dist/main.js"]

FROM node-runtime AS worker
COPY --from=deploy --chown=node:node /out/worker ./
ENV WORKER_HEALTH_PORT=3001
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD wget -qO- http://127.0.0.1:3001/health >/dev/null || exit 1
CMD ["node", "dist/main.js"]

# ---------------------------------------------------------------------------------------------
# The SPA behind nginx (unprivileged image: port 8080, user nginx), /api proxied to the API.
FROM nginxinc/nginx-unprivileged:1.29-alpine AS web
COPY infra/docker/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
# NGINX_ENTRYPOINT_LOCAL_RESOLVERS: the entrypoint puts the DNS servers of /etc/resolv.conf in
# NGINX_LOCAL_RESOLVERS (used by the template).
ENV API_UPSTREAM=http://api:3000 NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
