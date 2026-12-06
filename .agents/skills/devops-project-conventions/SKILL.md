---
name: devops-project-conventions
description: >-
  Project-specific DevOps, Docker, GitHub Actions, deployment script, pnpm
  monorepo build, and Cloudflare conventions for Language Learner. This skill
  MUST be followed in priority over any other skill whenever there is a conflict on these points.
---

# Language Learner — DevOps & Deployment Project Conventions

Use the relevant installed Docker and CI/CD skills as the **general reference**. **Whenever any rule in this skill conflicts with another skill, this skill takes strict priority.**

---

## 1. Upstream Skill Overrides

- **Compose Filename (`docker-compose.yml`)**: Keep `docker-compose.yml` at the repository root. Do **not** rename it to `compose.yaml` (server scripts, deployment docs, and operational workflows expect `docker-compose.yml`).
- **Backend Dockerfile Path (`Dockerfile.backend`)**: The backend Dockerfile lives at `./Dockerfile.backend`, not `./Dockerfile`. Always pass `-f Dockerfile.backend` when building or verifying images manually, rather than assuming a root `Dockerfile`.
- **SQLite Host Bind Mount (`./backend/data:/app/data`)**: Keep `./backend/data:/app/data` as a host bind mount in `docker-compose.yml`—do **not** convert it into a Docker named volume. `backend/deploy.sh` relies on direct host-filesystem access to `./backend/data/dev.db` to create timestamped SQLite backups before running migrations or recreating containers. Keep `uploads_data:/app/uploads` as a named volume.

---

## 2. `pnpm` Monorepo & Docker Build Conventions

- **Workspace & Node Baseline**: Root `package.json` specifies `node >= 22` and `packageManager: "pnpm@10.12.1"` with `pnpm-workspace.yaml` (`backend`, `frontend`).
- **Pin `pnpm` in Docker**: Activate the exact workspace `pnpm` version from root `package.json` (via `corepack enable` / pinned version) rather than `pnpm@latest`, and always install with `pnpm install --frozen-lockfile`.
- **Native `better-sqlite3` Dependencies**: On `node:22-alpine` (including `linux/arm64`), the builder stage requires `python3`, `make`, and `g++` to compile `better-sqlite3`. Keep build toolchains strictly in the `builder` stage and out of the `runner` stage.
- **Production Packaging (`pnpm deploy`)**: Package the backend production dependency tree with `pnpm deploy --filter language-learner-backend --prod --legacy /app/out`, and copy compiled output (`dist`), generated Prisma client (`src/generated` → `dist/generated`), `prisma/`, and `prisma.config.ts` into the runner stage.

---

## 3. Remote Deployment & SQLite Migration Safety (`backend/deploy.sh`)

- **Fail-Fast Shell**: Keep `set -euo pipefail` at the top of `backend/deploy.sh`.
- **Backup Before Mutation**: Always preserve the automatic host backup (`cp ./backend/data/dev.db ./backend/data/dev.db.bak-<timestamp>`) **before** pulling images, running data migration scripts, or pushing schema changes.
- **Idempotent Data Migrations**: Any script in `backend/scripts/` (compiled via `tsconfig.scripts.json` and executed via `docker compose run --rm backend node dist/scripts/...`) MUST be idempotent so re-running a deploy after a partial failure never corrupts data.
- **Schema Push Caution**: `backend/deploy.sh` runs `prisma db push --accept-data-loss` after the data migration script. Before introducing destructive schema changes (column drops/renames), ensure the corresponding data migration script copies data safely first and test locally against a copy of `dev.db`.
- **Zero-Volume-Loss Restarts**: Never use `docker compose down -v` or `docker volume rm/prune` in deployment or recovery scripts.

---

## 4. GitHub Actions & CI/CD Workflows (`.github/workflows/`)

- **Backend Deploy Pipeline**: `.github/workflows/deploy-backend.yml` builds for ARM64 (`ubuntu-24.04-arm`) using Docker Buildx with GitHub Actions layer caching (`type=gha`), pushes to GHCR (`ghcr.io/<repo>_backend`), and deploys over SSH (`appleboy/ssh-action`).
- **Least-Privilege Permissions**: Define explicit `permissions:` blocks on every job (never leave deploy jobs with implicit default token permissions).
- **Concurrency & Path Filtering**: Keep `concurrency` groups on deploy workflows so overlapping pushes don't race on remote SSH execution, and keep `paths:` filters aligned with any root/backend files affecting the Docker build context.
- **Security Audits**: Run a CI security audit after adding or modifying any workflow under `.github/workflows/`.

---

## 5. Cloudflare Infrastructure (`cloudflared` & `wrangler`)

- **Backend Tunnel (`cloudflared`)**: Runs as a companion service in `docker-compose.yml` using `CLOUDFLARE_TUNNEL_TOKEN` from `.env` (`tunnel --no-autoupdate run --token ...`). Because traffic arrives through Cloudflare Tunnel, keep Express `trust proxy` = `1` in `backend/src/main.ts` so secure session cookies and client IPs work correctly.
- **Frontend SPA Deployment (`frontend/wrangler.jsonc`)**: Deployed as Cloudflare Workers Static Assets serving `./dist` with `"not_found_handling": "single-page-application"` so React Router v7 client routes resolve without 404s. Always run `pnpm --filter language-learner-frontend build` before deploying with Wrangler.

---

## 6. Verification Gate

Before concluding any DevOps, Docker, or CI/CD change:
```bash
docker compose config --quiet
bash -n backend/deploy.sh
```
