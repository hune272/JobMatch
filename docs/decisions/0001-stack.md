# 0001 — Stack

Status: accepted

- pnpm workspaces monorepo, TypeScript everywhere, Node.js LTS (24).
- web: React + Vite, React Router, TanStack Query, Tailwind CSS v4 + shadcn/ui.
- api: NestJS (REST, routes under /api/v1, Swagger at /api/docs), Mongoose, @nestjs/config.
- worker: standalone NestJS app, BullMQ queues (demo "ping" job).
- shared: Zod schemas and types used by web, api and worker.
- Infra: Docker Compose — mongodb-atlas-local (local Vector Search), Redis, Ollama (qwen2.5:7b, bge-m3).
- Tests: Vitest (web), Jest + Supertest (api). ESLint + Prettier at the root.
- All local data lives in `.data/` (git-ignored), including the pnpm store (`storeDir: .data/pnpm-store` in pnpm-workspace.yaml, relative so CI works too).
- Auth: single user, JWT access + refresh via `@nestjs/jwt`, global guard with `@Public()` opt-out, bcryptjs hashes.
- TypeScript pinned to ~5.9 (TS 7 not yet supported by typescript-eslint / Nest tooling).
- pnpm is provided via corepack shim in `.data/bin` (no admin rights / global install needed).
