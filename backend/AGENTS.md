# NestJS Backend Code Quality & Architecture Rules

All code written or modified in `backend/` MUST adhere to the installed official NestJS & Prisma skills (`nestjs`, `nestjs-feature`, `nestjs-production`, `prisma-cli`, `prisma-client-api`) and [backend-project-conventions](../.agents/skills/backend-project-conventions/SKILL.md).

---

## 1. Stack Scope & TypeScript Strictness

- **NestJS 11 + Express 5 + CommonJS**: `backend/tsconfig.json` compiles CommonJS with `"strict": true` (`noImplicitAny`, `strictNullChecks`). Do **not** add `.js` extensions to relative imports.
- **Zero Compiler Errors**: `pnpm --filter language-learner-backend exec tsc --noEmit` must pass with 0 errors.
- **No `any` Types**: Avoid `: any` and `as any` outside `.d.ts` declaration files.
- **DI Import Trap**: Never use `import type` for an `@Injectable()` class injected into a constructor (erases runtime decorator metadata).

---

## 2. Routing, DTOs & Validation

- **Global `'api'` Prefix**: `src/main.ts` sets `app.setGlobalPrefix('api')`. Controllers MUST use resource paths like `@Controller('lessons')`—never `@Controller('api/...')`.
- **Class DTOs**: Define validated request/query DTO classes in `<feature>/dto/` using `class-validator` and `class-transformer` (`@Type(...)`), enforced by global `ValidationPipe({ whitelist: true, transform: true })`. Reserve `zod` for AI structured output schemas (`src/ai/schemas/`).
- **`@IsOptional()` vs `null`**: Remember `@IsOptional()` lets `null` through; use `@ValidateIf((_, v) => v !== undefined)` on fields that may be omitted but must never be `null`.

---

## 3. Multi-Tenancy, Data Concurrency & SQLite JSON

- **Mandatory `userId` Scoping**: Every Prisma read, update, and delete on user-owned models MUST filter by `userId` (`req.user.id` from `AuthenticatedRequest`) inside the query's `where` clause.
- **Atomic Writes & Unique Violations**: Prefer owner-scoped `updateMany`/`deleteMany` (checking `count === 0` → `NotFoundException`) over read-then-write, and catch Prisma `P2002` → `ConflictException` (409) instead of relying on racy pre-checks.
- **Short Local Transactions**: Wrap multi-table mutations in `this.prisma.$transaction(...)`, and never `await` external HTTP/LLM calls inside a transaction (prevents holding SQLite write locks).
- **Schema & JSON Safety**: Keep `onDelete: Cascade` on user-owned relations, store timestamps in UTC, and safely `JSON.parse`/`JSON.stringify` SQLite JSON `String` columns (`Rule.examples`, `Lesson.lessonData`, `Lesson.userSubmission`, `Lesson.aiFeedback`) with typed fallbacks.

---

## 4. Architecture, AI Resilience & Security

- **Thin Controllers & Cohesive Services**: Controllers handle HTTP routing, guards, DTO binding, and status codes; business logic belongs in injectable services. Aim for business-logic services under **300 lines** where practical (prompt-template services such as `ai-prompt.service.ts` are an expected exception when separated from orchestration).
- **Stateless Singletons & Logging**: Never store per-request user state on service instances. Use `private readonly logger = new Logger(ClassName.name)`—never `console.*`.
- **AI Resilience**: Build per-request OpenAI SDK clients via `AiLlmCallerService`, apply exponential backoff on 429 rate limits, strip markdown fences before parsing JSON, and validate grading payloads with Zod.
- **Auth, Guards & Secrets**: Protect routes with `AuthenticatedGuard` (plus `AdminGuard` / `AiAccessGuard`). Encrypt user `api_key` values with AES-256-GCM via `SettingsCryptoService` (`SESSION_SECRET`) and never expose raw keys in responses (`hasApiKey: boolean` only).

---

## 5. Verification Checklist

Before concluding backend work:
1. `pnpm --filter language-learner-backend exec tsc --noEmit` (0 errors)
2. `pnpm --filter language-learner-backend build`
3. `bash .agents/skills/backend-project-conventions/scripts/quick-audit.sh`
