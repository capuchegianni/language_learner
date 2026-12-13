# 🌍 Language Learner - AI Language Tutor & Progress Tracker

Language Learner is a daily language learning application built around AI-driven grammar rule proposals, structured daily exercises, spaced repetition, vocabulary/rule tracking, and multimodal grading (typed answers and/or handwritten notebook photos).

Configured for **Korean from English** by default, it supports **26 selectable languages** and any custom native/target language pairing via Settings.

---

## Key Features

- **Personalized Daily Lessons**: Get AI-proposed grammar rules tailored to what you already know, generate structured rules + new vocabulary (`wordsCount`), and complete 3-stage exercises.
- **Rule Review & Multi-Attempt Lesson Retries**: Generate fresh practice lessons on any already-learned rule using known vocabulary without adding new words, or retry any existing lesson multiple times while keeping full history and receiving progress-aware comparative AI feedback.
- **Interactive Practice**: Learn new words, grammar explanations, and multi-step exercises directly in the app with draft autosave.
- **Typed & Handwritten Grading**: Submit answers by typing or uploading photos of your handwritten notebook practice for AI-powered transcription, corrections, and scoring.
- **Vocabulary & Rule Banks**: Automatically build a searchable personal dictionary and grammar reference as you complete lessons, with notes and cached neural audio pronunciation across all 26 languages.
- **Flexible AI Setup**: Use built-in managed AI plans or connect your own OpenAI-compatible provider (OpenAI, Gemini, Groq, Ollama, etc.) in Settings.
- **Themes & Data Portability**: Switch between light and dark editorial reading themes, and export, import, or reset your learning data anytime.

---

## Architecture Highlights

- **Content vs. Attempts Data Model (`backend/prisma/schema.prisma`)**: `Lesson` and `LessonExercise` hold immutable prompt definitions, while `LessonAttempt` and `ExerciseAttempt` store each attempt's submission, OCR text, score, feedback, and structured corrections (with at most one open `GENERATED`/`SUBMITTED` attempt per lesson).
- **Modular AI Prompts (`backend/src/ai/`)**: `AiPromptService` composes modular prompt builders under `backend/src/ai/prompts/` (`shared/`, `rules/`, `lessons/`, `grading/`), backing `AiService` methods `proposeRules`, `generateRule`, `generateInitialLesson`, `generateRuleReviewLesson`, and `gradeSubmission`.
- **Separated Rule & Lesson APIs**:
  - `RulesModule` (`backend/src/rules/`): `GET /api/rules/proposals`, `POST /api/rules/proposals/replace`, and `POST /api/rules/generate` (`RuleProposalsService`, `RuleGeneratorService`).
  - `LessonsModule` (`backend/src/lessons/`): `POST /api/lessons/generate` (`{ ruleId, isReview?, wordsCount? }`), `POST /api/lessons/:id/attempts`, `POST /api/lessons/:id/attempts/:attemptNumber/submit`, `DELETE /api/lessons/:id/attempts/:attemptNumber` (`LessonAttemptsService`, `LessonGradingService`).
- **Frontend Lesson & Attempt Flow (`frontend/src/`)**: `/lessons/new` (`NewLesson`), `/lessons/:id/attempts/:attemptNumber` (`AttemptWorkspace`), and `/lessons/:id/attempts/:attemptNumber/result` (`AttemptResult`), sharing components under `src/components/Lesson/` and `GenerateRuleLessonModal`.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, React Router v7, Vanilla CSS (Broadsheet Design System), `lucide-react`, `canvas-confetti`.
- **Backend**: NestJS 11 (CommonJS, TypeScript), Express 5, Prisma ORM v7 (`@prisma/adapter-better-sqlite3`), SQLite (`dev.db` + `sessions.db`), Passport Google OAuth 2.0, `class-validator` + `zod`.
- **AI**: OpenAI SDK v6 with dynamic `baseURL` routing and multimodal Vision support.
- **Deployment**: Docker Compose (`backend` + `cloudflared` tunnel) and Cloudflare Pages (`wrangler`) for the static frontend.

---

## Quick Start

### Prerequisites

- Node.js `>= 22` and `pnpm`
- Google OAuth 2.0 credentials (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`)
- At least one Gemini API key (`GEMINI_API_KEY`) for managed plans, or custom provider keys configured per user in Settings

### 1. Configure Environment

```bash
cp .env.example .env
```

Fill in `.env` (at minimum `DATABASE_URL`, `SESSION_SECRET`, `FRONTEND_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, and `GEMINI_API_KEY` / `ADMIN_EMAILS`).

### 2. Local Development

```bash
# Install workspace dependencies
pnpm install

# Run Prisma SQLite migrations (first run or after schema changes)
cd backend && pnpm prisma:migrate && cd ..

# Terminal 1 — Start NestJS backend (generates Prisma client + watch mode on :3000)
cd backend && pnpm start:dev

# Terminal 2 — Start Vite frontend (dev server on :5173, proxying /api -> :3000)
cd frontend && pnpm dev
```

Open `http://localhost:5173` in your browser.

### 3. Docker Compose (Backend + Cloudflare Tunnel)

```bash
docker compose up --build -d
```

This runs the `backend` service bound to `127.0.0.1:3000` (persisting `./backend/data` and `uploads_data`) alongside `cloudflared` using `CLOUDFLARE_TUNNEL_TOKEN` from `.env`.
