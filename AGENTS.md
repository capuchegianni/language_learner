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

## Architecture Overview

### Data Model (`backend/prisma/schema.prisma`)
- **Lesson content vs. attempts separation**:
  - `Lesson` stores immutable lesson metadata (`id`, `title`, `date`, `ruleId`, `isReview`, `rawPrompt`, `userId`, timestamps) and links to `LessonExercise` (`exerciseNumber`, `instruction`, prompt-only `content` JSON) and `LessonAttempt`.
  - `LessonAttempt` (`attemptNumber`, `status` [`GENERATED` | `SUBMITTED` | `GRADED`], `wordsCount`, `submissionImage`, `overallScore`, `generalFeedback`, `handwrittenOcrText`, `completedAt`, `@@unique([lessonId, attemptNumber])`), `LessonAttemptWord` (`lessonAttemptId`, `wordId`, `@@id([lessonAttemptId, wordId])`), and `ExerciseAttempt` (`lessonAttemptId`, `lessonExerciseId`, `exerciseNumber`, `userSubmission`, `score`, `feedback`, `corrections`, `@@unique([lessonAttemptId, exerciseNumber])`) track every attempt and its linked words independently.
  - At most one open (`GENERATED` / `SUBMITTED`) attempt may exist per lesson at a time.
  - `LessonProposal` stores proposed new grammar rules (`isReview` removed).

### Modular AI Layer (`backend/src/ai/`)
- `services/ai-prompt.service.ts` is a thin prompt composer (< 120 lines) delegating to single-purpose builders under `backend/src/ai/prompts/`:
  - `shared/`: `role-intro.prompt.ts`, `submission-formatter.ts`
  - `rules/`: `rule-proposals.prompt.ts`, `rule-generation.prompt.ts`
  - `lessons/`: `rule-context.prompt.ts`, `vocabulary-section.prompt.ts`, `rule-review-history.prompt.ts`, `ex1-section.prompt.ts`, `ex2-section.prompt.ts`, `ex3-section.prompt.ts`
  - `grading/`: `grading-reference.prompt.ts`, `grading-guidelines.prompt.ts`, `attempt-comparison.prompt.ts`, `grading-schema.prompt.ts`
- `AiService` exposes five distinct methods: `proposeRules`, `generateRule`, `generateInitialLesson`, `generateRuleReviewLesson`, and `gradeSubmission` (supporting history-aware `GradingHistoryContext` for lesson retries and cross-lesson rule reviews).

### Backend Module Separation (`RulesModule` vs. `LessonsModule`)
- **`RulesModule` (`backend/src/rules/`)**: Owns rule CRUD, rule proposals, and standalone AI rule generation via `RulesController`, `RulesService`, `RuleProposalsService`, and `RuleGeneratorService`:
  - `GET /api/rules/proposals`, `POST /api/rules/proposals/replace`, `POST /api/rules/generate` (all guarded by `AiAccessGuard`; `generateRule` validates/deduplicates by `{ userId, title }` and enforces the daily orphan-rule cap without incrementing `LESSON_GENERATION`).
- **`LessonsModule` (`backend/src/lessons/`)**: Owns lesson generation, attempt lifecycle, grading, and queries via `LessonsController`, `LessonsService`, `LessonGeneratorService`, `LessonAttemptsService`, `LessonGradingService`, and `LessonQueriesService`:
  - `POST /api/lessons/generate` accepts `{ ruleId, isReview?, wordsCount? }` (checks & increments `LESSON_GENERATION`; links new words to Attempt #1 via `LessonAttemptWord`, creating 0 new words when `isReview: true`).
  - `POST /api/lessons/:id/attempts` starts or resumes the single open attempt (0 credits; on a lesson with 0 attempts, creates Attempt #1 reusing the existing `Lesson` and `LessonExercise` rows with `wordsCount: 0` and no linked words).
  - `POST /api/lessons/:id/attempts/:attemptNumber/submit` grades via `LessonGradingService` with `GradingHistoryContext` (checks & increments `LESSON_CORRECTION`).
  - `DELETE /api/lessons/:id/attempts/:attemptNumber` deletes only that specific attempt (keeping the parent `Lesson`, its `LessonExercise` rows, and Word Bank entries intact even if it was the only attempt).
  - Also exposes `GET /api/lessons/stats`, `GET /api/lessons`, `GET /api/lessons/:id`, and `DELETE /api/lessons/:id` (supporting `?deleteAssociatedWords=true` and `?deleteAssociatedRule=true`).

### Frontend Routes, Pages & Shared Components (`frontend/src/`)
- **Lesson & Attempt Routes (`src/App.tsx`)**:
  - `/lessons/new` → `NewLesson` (2-step generation: `POST /api/rules/generate` then `POST /api/lessons/generate`).
  - `/lessons/:id/attempts/:attemptNumber` → `AttemptWorkspace` (interactive practice & localStorage draft persistence; hides `WordsLearned` and `RuleExplanation` on retries or `isReview` lessons).
  - `/lessons/:id/attempts/:attemptNumber/result` → `AttemptResult` (graded score, corrections, retry/resume, and rule-review launch; retired `LessonDetail` and `/lessons/:id` / `/lessons/:id/resume`).
- **Shared Lesson UI**:
  - `src/components/Lesson/`: `ExercisePhase` (including `ExerciseOne`), `RuleExplanation`, `WordsLearned`, and `StepIndicator` (`mode: 'full' | 'practice'`).
  - `src/components/GenerateRuleLessonModal/`: shared modal for starting a Rule Review lesson (`isReview: true`) from `RuleBank` or `AttemptResult`.
  - `src/components/DeleteLessonModal/`: shared confirmation modal for deleting a lesson (with optional Word Bank and sole-lesson Rule Bank cleanup checkboxes) used by `LessonHistory` and `Dashboard`.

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
