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
- **Pin `pnpm` in Docker**: Activate the exact workspace `pnpm@10.12.1` version from root `package.json` via `corepack` with a shared `COREPACK_HOME=/usr/local/share/corepack` (readable by non-root `USER node`), use BuildKit cache mounts for `apk` and the `pnpm` store, and always install with `pnpm install --frozen-lockfile`.
- **Non-Root Runtime (`USER node` + Group-Shared SQLite Mount)**: Run the `runner` stage as `USER node` (`UID 1000`, `GID 1000`) with `--chown=node:node` on copied artifacts and `/app/uploads` + `/app/data`, a TCP `HEALTHCHECK`, and `umask 0002` before `exec node dist/main` so SQLite `-wal`/`-shm` files remain `0664` (`rw-rw-r--`) when `./backend/data` is shared with the host deploy user's group (`1000:<deploy_group>`, mode `2775`).
- **Native `better-sqlite3` Dependencies**: On `node:22-alpine` (including `linux/arm64`), the builder stage requires `python3`, `make`, and `g++` to compile `better-sqlite3`. Keep build toolchains strictly in the `builder` stage and out of the `runner` stage.
- **Production Packaging (`pnpm deploy`)**: Package the backend production dependency tree with `pnpm deploy --filter language-learner-backend --prod --legacy /app/out`, and copy compiled output (`dist`), generated Prisma client (`src/generated` → `dist/generated`), `prisma/`, and `prisma.config.ts` into the runner stage.

---

## 3. Remote Deployment & SQLite Migration Safety (`backend/deploy.sh`)

- **Fail-Fast Shell**: Keep `set -euo pipefail` at the top of `backend/deploy.sh`.
- **WAL-Safe Backup & Rotation Before Mutation**: Always preserve the automatic host backup (`./backend/data/dev.db.bak-<timestamp>`) using `sqlite3 .backup` (or stopping `backend` briefly before `cp` if `sqlite3` is absent) **before** running database migrations, and rotate backups so the 7 most recent snapshots are retained.
- **Prisma Migrate (`prisma migrate deploy`)**: Schema and data migrations live in versioned SQL files under `backend/prisma/migrations/` (generated locally via `pnpm prisma:migrate` / `prisma migrate dev --create-only` with any data-copy SQL placed before destructive drops) and are applied unattended in production via `docker compose run --rm --no-deps backend pnpm exec prisma migrate deploy`. Do **not** use `prisma db push --accept-data-loss` in deployment scripts.
- **Post-Deploy Health Verification**: Wait for the `backend` container healthcheck to report `healthy` after `docker compose up -d backend` before marking a deployment successful.
- **Zero-Volume-Loss Restarts**: Never use `docker compose down -v` or `docker volume rm/prune` in deployment or recovery scripts.

---

## 4. GitHub Actions & CI/CD Workflows (`.github/workflows/`)

- **Backend Deploy Pipeline**: `.github/workflows/deploy-backend.yml` builds for ARM64 (`ubuntu-24.04-arm`) using Docker Buildx with GitHub Actions layer caching (`type=gha`), pushes to GHCR (`ghcr.io/<repo>_backend`), and deploys over SSH (`appleboy/ssh-action`).
- **Least-Privilege Permissions & Action Pinning**: Define explicit `permissions:` blocks on workflow and job levels (`permissions: {}` on jobs needing no token scopes) and pin all third-party actions to full 40-character commit SHAs with `# vX.Y.Z` comments.
- **Concurrency & Path Filtering**: Keep `concurrency` groups with `cancel-in-progress: false` on deploy workflows so an active SSH migration is never killed mid-flight while intermediate queued runs collapse to the latest run, and keep `paths:` filters aligned with any root/backend files affecting the Docker build context or Compose config (`Dockerfile.backend`, `.dockerignore`, `docker-compose.yml`, etc.).
- **Security Audits**: Run a CI security audit after adding or modifying any workflow under `.github/workflows/`.

---

## 5. Cloudflare Infrastructure (`cloudflared` & `wrangler`)

- **Backend Tunnel (`cloudflared`)**: Runs as a companion service in `docker-compose.yml` pinned to a specific version tag, waiting on `backend` (`condition: service_healthy`), and using `CLOUDFLARE_TUNNEL_TOKEN` from `.env` (`tunnel --no-autoupdate run --token ...`). Bind `backend` host port to `127.0.0.1:3000:3000` rather than `0.0.0.0`. Because traffic arrives through Cloudflare Tunnel, keep Express `trust proxy` = `1` in `backend/src/main.ts` so secure session cookies and client IPs work correctly.
- **Frontend SPA Deployment (`frontend/wrangler.jsonc`)**: Deployed as Cloudflare Workers Static Assets serving `./dist` with `"not_found_handling": "single-page-application"` so React Router v7 client routes resolve without 404s. Always run `pnpm --filter language-learner-frontend build` before deploying with Wrangler.

---

## 6. Verification Gate

Before concluding any DevOps, Docker, or CI/CD change:
```bash
docker compose config --quiet
bash -n backend/deploy.sh
```
