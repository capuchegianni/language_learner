# Data Concurrency, SQLite JSON & AI Patterns

Repo-specific persistence and resilience recipes complementing `prisma-client-api`.

---

## 1. Owner-Scoped Atomic Queries & P2002 Mapping

Avoid `findUnique({ where: { id } })` followed by an in-memory `if (row.userId !== userId)` check, and avoid read-then-save races:

```typescript
// Owner-scoped fetch
const rule = await this.prisma.rule.findFirst({
  where: { id, userId },
});
if (!rule) {
  throw new NotFoundException(`Rule '${id}' not found`);
}

// Owner-scoped delete (atomic, no pre-fetch needed)
const deleted = await this.prisma.word.deleteMany({
  where: { id, userId },
});
if (deleted.count === 0) {
  throw new NotFoundException(`Word '${id}' not found`);
}
```

When creating records with unique constraints (e.g., `(userId, targetLanguage)` on `Word`), map Prisma's unique-constraint error code `P2002` to `ConflictException` (409):

```typescript
import { Prisma } from '../generated/prisma/client';

try {
  return await this.prisma.word.create({ data: { userId, ...dto } });
} catch (err) {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    throw new ConflictException('Entry already exists for this user');
  }
  throw err;
}
```

---

## 2. Short Local Transactions (No External Awaits)

SQLite locks writes during a transaction. Run external AI/HTTP calls **before** or **after** `this.prisma.$transaction(...)`, never inside:

```typescript
// 1. External LLM call outside any DB transaction
const generated = await this.aiService.generateLesson(userId, dto);

// 2. Short, atomic DB persistence inside $transaction
return this.prisma.$transaction(async (tx) => {
  const lesson = await tx.lesson.create({
    data: { userId, lessonData: JSON.stringify(generated), ... },
  });
  await tx.lessonAttemptWord.createMany({ data: ... });
  return lesson;
});
```

---

## 3. SQLite Serialized JSON Helpers

`Rule.examples`, `Lesson.lessonData`, `Lesson.userSubmission`, and `Lesson.aiFeedback` are stored as `String` in SQLite. Always guard reads against legacy or malformed strings:

```typescript
export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return (JSON.parse(raw) as T) ?? fallback;
  } catch {
    return fallback;
  }
}
```

---

## 4. AI Output Sanitization & Secret Safety

- Strip markdown fences (` ```json ... ``` `) before `JSON.parse()` on LLM text responses, then validate structured outputs (such as grading payloads) with Zod (`src/ai/schemas/grading.schema.ts`).
- Retry transient `429` rate-limit errors with exponential backoff in `AiLlmCallerService`.
- Encrypt user API keys with `SettingsCryptoService.encryptSecret()` before storing in `Setting` (`key = 'api_key'`), and never expose decrypted values in `SettingsController` responses.
