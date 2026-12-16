---
name: backend-project-conventions
description: >-
  Project-specific architecture, official-skill overrides, multi-tenancy
  scoping, Prisma/SQLite concurrency & JSON patterns, Passport session auth,
  and AI resilience rules for the Language Learner NestJS 11 backend. This skill MUST be followed in priority over any other skill whenever there is a conflict on these points
---

# Language Learner — Backend Project Conventions

Use the relevant installed backend skills as the **primary NestJS & Prisma engineering reference**. Apply this skill for project-specific stack overrides, multi-tenancy rules, and general database concurrency principles. **Whenever any rule in this skill conflicts with another skill, this skill takes strict priority.**

---

## 1. Stack Scope & Official-Skill Overrides

- **NestJS 11 + Express 5 + CommonJS**: `backend/tsconfig.json` compiles CommonJS with `"strict": true` (`noImplicitAny`, `strictNullChecks`). Do **not** add `.js` extensions to relative imports, avoid `: any` / `as any` outside `.d.ts` files, and ignore NestJS 12 ESM / `NodeAdapter` specifics in generic skills.
- **DI Import Trap**: Never use `import type` for an `@Injectable()` class injected into a constructor (erases runtime decorator metadata).
- **Global `'api'` Route Prefix**: `backend/src/main.ts` calls `app.setGlobalPrefix('api')`. Controllers MUST use resource paths like `@Controller('lessons')` or `@Controller('vocabulary')` — **never** `@Controller('api/lessons')` (which double-prefixes to `/api/api/...`).
- **HTTP Validation (`class-validator` + `ValidationPipe`)**: `main.ts` binds `new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false })`. Define DTO classes in `<feature>/dto/` using `class-validator` and `class-transformer` (not `StandardSchemaValidationPipe` / `@Body({ schema })`). Reserve `zod` for AI structured output validation (`src/ai/schemas/grading.schema.ts`).
  - *Watch out for `@IsOptional()` + `null`*: `@IsOptional()` allows `null` through; use `@ValidateIf((_, v) => v !== undefined)` on DTO fields that may be omitted but must never be `null`.
- **Auth & Sessions (Passport + SQLite Sessions)**: Protected endpoints use `@UseGuards(AuthenticatedGuard)` (plus `AdminGuard` for `/admin` and `AiAccessGuard` for AI-backed routes), extracting `req.user.id` via `@Req() req: AuthenticatedRequest`. Sessions use `passport` + `express-session` + `SqliteSessionStore` (`sessions.db`) with `trust proxy` = `1`. Do not introduce `@nestjs/authentication` or `@nestjs/authorization`.
- **Persistence (Prisma v7 + SQLite)**: Uses `@prisma/client` + `@prisma/adapter-better-sqlite3` with Prisma Migrate (`prisma/migrations/`, `prisma migrate dev` locally and `prisma migrate deploy` in production) via singleton `PrismaService`.
- **No Test Runner Yet**: `backend/package.json` has no Jest/Vitest/Supertest setup. Ignore test-runner guidance unless explicitly adding test infrastructure.

---

## 2. Multi-Tenancy, Security & Data Concurrency

1. **Mandatory `userId` Scoping in Queries**: Every read, update, and delete on user-owned models (`Word`, `Rule`, `Lesson`, `LessonExercise`, `LessonAttempt`, `LessonAttemptWord`, `Setting`, `LessonProposal`, `UsageRecord`, `UserAiRestriction`) MUST filter by `userId` inside the Prisma `where` clause—never fetch by `id` alone and check ownership in JS.
2. **Avoid Read-Then-Write Races**: Perform owner-scoped updates/deletes directly (`updateMany` / `deleteMany` with `{ id, userId }`, or compound unique `where`, throwing `NotFoundException` when `count === 0`) or wrap multi-step invariants in `this.prisma.$transaction(...)`.
3. **Map Unique Constraint Violations**: On create/update of unique fields (e.g., `(userId, targetLanguage)` on `Word`, `(userId, title)` on `Rule`), insert directly or catch Prisma `P2002` and throw `ConflictException` (409) instead of relying solely on pre-checks that race under concurrent requests.
4. **Short Local Transactions Only**: Never `await` external LLM/HTTP calls or slow file I/O inside `this.prisma.$transaction(...)` (prevents holding SQLite write locks).
5. **Schema Cascades & UTC Timestamps**: Keep `onDelete: Cascade` on user-owned relations in `prisma/schema.prisma`, store timestamps in UTC, and prefer cursor pagination over large `OFFSET`s when paginating growing tables.
6. **Secret Encryption (`api_key`)**: Encrypt user LLM keys with AES-256-GCM via `SettingsCryptoService` (`SESSION_SECRET`) before DB writes, and never return decrypted keys in API responses (expose `hasApiKey: boolean` only).
7. **Serialized JSON String Columns**: SQLite stores JSON as `String` (`Rule.examples`, `Lesson.lessonData`, `Lesson.userSubmission`, `Lesson.aiFeedback`). Always `JSON.stringify()` on write and parse safely with typed fallbacks on read.

See [Data Concurrency, SQLite JSON & AI Patterns](./references/data-and-ai-patterns.md) for code recipes.

---

## 3. Services, AI Resilience & Code Hygiene

- **Service Size Guideline**: Aim to keep business-logic services under **300 lines** where practical by splitting cohesive sub-services (as in `lessons/services/`, `settings/services/`, `ai/services/`). Prompt-template or static-data services containing large LLM instruction blocks (such as `ai-prompt.service.ts`) are an expected exception when separated from orchestration.
- **AI Client Pattern**: Build per-request OpenAI SDK clients via `AiLlmCallerService.getClient(userId)` (supporting user `baseURL` / model overrides or server plan defaults), apply exponential backoff on 429 rate limits, strip markdown code fences before JSON parsing, and validate grading payloads with Zod (`grading.schema.ts`).
- **Stateless Singletons, Logging & Errors**: Never store per-request user state on service instances. Use `private readonly logger = new Logger(ClassName.name)` (never `console.*`) and throw NestJS built-in `HttpException`s (`NotFoundException`, `BadRequestException`, `ConflictException`, `ForbiddenException`, `UnauthorizedException`).
- **API Contract Continuity**: Before changing endpoint paths, DTO fields, or response shapes, cross-check `frontend/src/services/api.ts` and `frontend/src/types/index.ts`.

---

## 4. Verification Gate

Run before concluding any backend change:
```bash
pnpm --filter language-learner-backend exec tsc --noEmit
pnpm --filter language-learner-backend build
bash .agents/skills/backend-project-conventions/scripts/quick-audit.sh
```
