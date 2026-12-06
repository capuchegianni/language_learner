# Language Learner — AI-Powered Language Tutor & Progress Tracker

A full-stack daily language learning app with AI-driven lesson generation, vocabulary/grammar tracking, spaced repetition, multimodal grading (text + handwritten images via AI Vision), daily usage quotas/moderation, and JSON data import/export.

## Agent Guidelines & Skills

- **Backend rules**: [backend/AGENTS.md](backend/AGENTS.md)
- **Frontend rules**: [frontend/AGENTS.md](frontend/AGENTS.md)
- **Project skills**: `.agents/skills/backend-project-conventions`, `.agents/skills/frontend-project-conventions`, `.agents/skills/documentation-sync`
- **Framework skills**: `nestjs`, `nestjs-feature`, `nestjs-production`, `nestjs-testing`, `prisma-cli`, `prisma-client-api`, `vercel-react-best-practices`, `vercel-composition-patterns`, `vercel-react-view-transitions`, `web-design-guidelines`

## Tech Stack & Workspace Layout

- **Monorepo**: `pnpm` workspaces (`backend/` + `frontend/`), Node.js `>= 22`.
- **Backend (`backend/`)**: NestJS 11 (CommonJS, TypeScript), Express 5, Prisma ORM v7 + `better-sqlite3` (`backend/data/dev.db`), Passport Google OAuth 2.0 + `SqliteSessionStore` (`sessions.db`), OpenAI SDK v6.
  - Modules: `auth/`, `admin/`, `ai/`, `lessons/`, `moderation/`, `prisma/`, `rules/`, `settings/`, `usage/`, `vocabulary/`.
- **Frontend (`frontend/`)**: React 19 (`19.2.8`), TypeScript, Vite 8 (proxies `/api` → `localhost:3000`), React Router v7, Vanilla CSS (Broadsheet Design System), Axios.
- **Deployment**: `docker-compose.yml` (`backend` + `cloudflared` tunnel) and Cloudflare Pages (`wrangler` for `frontend/`).

## Cross-Cutting Rules

1. **TypeScript everywhere** — Avoid `any` types outside `.d.ts` declaration boundaries.
2. **User-scoped data** — Never query user-owned models without a `userId` filter.
3. **Preserve existing comments and docstrings** unless directly tied to a code change.
4. **No test runner yet** — Neither workspace currently has Jest/Vitest test files.
5. **SQLite / Prisma** — Generated client lives in `backend/src/generated/prisma/` (gitignored). Uses `prisma db push` (no migrations).
6. **No ESLint config** — Verify with `tsc --noEmit` and the `quick-audit.sh` scripts in the project skills.
7. **Keep docs synced** — Follow `.agents/skills/documentation-sync/SKILL.md` after meaningful additions, edits, or deletions.

## Development Commands

```bash
# Install dependencies (workspace root)
pnpm install

# Backend (runs prisma generate + watch mode)
cd backend && pnpm start:dev

# Frontend (Vite dev server)
cd frontend && pnpm dev

# Prisma client & SQLite schema sync
cd backend && pnpm prisma:generate
cd backend && pnpm prisma:migrate

# Type checks & production builds
pnpm --filter language-learner-backend exec tsc --noEmit
pnpm --filter language-learner-backend build
pnpm --filter language-learner-frontend exec tsc --noEmit
pnpm --filter language-learner-frontend build

# Docker Compose (backend + cloudflared)
docker compose up --build -d
```

## Environment Variables

See `.env.example`: `DATABASE_URL`, `PORT`, `VITE_BACKEND_URL`, `FRONTEND_URL`, `CLOUDFLARE_TUNNEL_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, `SESSION_SECRET`, `NODE_ENV`, `GEMINI_API_KEY`, `GEMINI_PREMIUM_API_KEY`, `ADMIN_EMAILS`.
