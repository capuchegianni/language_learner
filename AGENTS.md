# Language Learner — AI-Powered Language Tutor & Progress Tracker

A full-stack daily language learning app with AI-driven lesson generation, vocabulary/grammar tracking, spaced repetition, multimodal grading (text + handwritten images via AI Vision), daily usage quotas/moderation, and JSON data import/export.

## Agent Guidelines & Skills

**[IMPORTANT]** Before starting any task, review all available skill names and descriptions in `.agents/skills` and load any skill that applies to the task.

## Tech Stack & Workspace Layout

- **Monorepo**: `pnpm` workspaces (`backend/` + `frontend/`), Node.js `>= 22`.
- **Backend (`backend/`)**: NestJS 11 (CommonJS, TypeScript), Express 5, Prisma ORM v7 + `better-sqlite3` (`backend/data/dev.db`), Passport Google OAuth 2.0 + `SqliteSessionStore` (`sessions.db`), OpenAI SDK v6, `msedge-tts`.
  - Modules: `auth/`, `admin/`, `ai/`, `lessons/`, `moderation/`, `prisma/`, `rules/`, `settings/`, `tts/`, `usage/`, `vocabulary/`.
- **Frontend (`frontend/`)**: React 19 (`19.2.8`), TypeScript, Vite 8 (proxies `/api` → `localhost:3000`), React Router v7, Vanilla CSS (Broadsheet Design System), Axios.
- **Deployment**: `docker-compose.yml` (`backend` + `cloudflared` tunnel) and Cloudflare Pages (`wrangler` for `frontend/`).

## Development Commands

```bash
# Install dependencies (workspace root)
pnpm install

# Backend (runs prisma generate + watch mode)
cd backend && pnpm start:dev

# Frontend (Vite dev server)
cd frontend && pnpm dev

# Prisma client & SQLite migrations
cd backend && pnpm prisma:generate
cd backend && pnpm prisma:migrate
cd backend && pnpm prisma:migrate:deploy

# Type checks & production builds
pnpm --filter language-learner-backend exec tsc --noEmit
pnpm --filter language-learner-backend build
pnpm --filter language-learner-frontend exec tsc --noEmit
pnpm --filter language-learner-frontend build

# Docker Compose (backend + cloudflared for production running)
docker compose up --build -d
```

## Environment Variables

See `.env.example`.
