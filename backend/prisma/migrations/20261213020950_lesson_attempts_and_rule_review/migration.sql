PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

-- CreateTable
CREATE TABLE "LessonAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "lessonId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'GENERATED',
    "wordsCount" INTEGER NOT NULL DEFAULT 0,
    "submissionImage" TEXT,
    "overallScore" INTEGER,
    "generalFeedback" TEXT,
    "handwrittenOcrText" TEXT,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LessonAttempt_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LessonAttemptWord" (
    "lessonAttemptId" TEXT NOT NULL,
    "wordId" TEXT NOT NULL,

    PRIMARY KEY ("lessonAttemptId", "wordId"),
    CONSTRAINT "LessonAttemptWord_lessonAttemptId_fkey" FOREIGN KEY ("lessonAttemptId") REFERENCES "LessonAttempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LessonAttemptWord_wordId_fkey" FOREIGN KEY ("wordId") REFERENCES "Word" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ExerciseAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "lessonAttemptId" TEXT NOT NULL,
    "lessonExerciseId" TEXT NOT NULL,
    "exerciseNumber" INTEGER NOT NULL,
    "userSubmission" JSONB,
    "score" INTEGER,
    "feedback" TEXT,
    "corrections" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ExerciseAttempt_lessonAttemptId_fkey" FOREIGN KEY ("lessonAttemptId") REFERENCES "LessonAttempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExerciseAttempt_lessonExerciseId_fkey" FOREIGN KEY ("lessonExerciseId") REFERENCES "LessonExercise" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Backfill LessonAttempt
INSERT INTO "LessonAttempt" (
    "id", "lessonId", "attemptNumber", "status", "wordsCount", "submissionImage",
    "overallScore", "generalFeedback", "handwrittenOcrText", "completedAt",
    "createdAt", "updatedAt"
)
SELECT
    'att1-' || "id",
    "id",
    1,
    "status",
    "wordsCount",
    "submissionImage",
    "overallScore",
    "generalFeedback",
    "handwrittenOcrText",
    CASE WHEN "status" = 'GRADED' THEN "updatedAt" ELSE NULL END,
    "createdAt",
    "updatedAt"
FROM "Lesson";

-- Backfill LessonAttemptWord
INSERT INTO "LessonAttemptWord" ("lessonAttemptId", "wordId")
SELECT
    'att1-' || "lessonId",
    "wordId"
FROM "LessonWord";

-- DropTable
DROP TABLE "LessonWord";

-- Backfill ExerciseAttempt
INSERT INTO "ExerciseAttempt" (
    "id", "lessonAttemptId", "lessonExerciseId", "exerciseNumber",
    "userSubmission", "score", "feedback", "corrections",
    "createdAt", "updatedAt"
)
SELECT
    'exatt1-' || "id",
    'att1-' || "lessonId",
    "id",
    "exerciseNumber",
    "userSubmission",
    "score",
    "feedback",
    "corrections",
    "createdAt",
    "updatedAt"
FROM "LessonExercise";

-- Delete legacy review proposals
DELETE FROM "LessonProposal" WHERE "isReview" = 1;

-- RedefineTables
CREATE TABLE "new_Lesson" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ruleId" TEXT,
    "isReview" BOOLEAN NOT NULL DEFAULT false,
    "rawPrompt" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Lesson_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "Rule" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Lesson_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Lesson" ("createdAt", "date", "id", "isReview", "rawPrompt", "ruleId", "title", "updatedAt", "userId") SELECT "createdAt", "date", "id", "isReview", "rawPrompt", "ruleId", "title", "updatedAt", "userId" FROM "Lesson";
DROP TABLE "Lesson";
ALTER TABLE "new_Lesson" RENAME TO "Lesson";
CREATE INDEX "Lesson_ruleId_idx" ON "Lesson"("ruleId");
CREATE INDEX "Lesson_userId_idx" ON "Lesson"("userId");

CREATE TABLE "new_LessonExercise" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "lessonId" TEXT NOT NULL,
    "exerciseNumber" INTEGER NOT NULL,
    "instruction" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LessonExercise_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_LessonExercise" ("content", "createdAt", "exerciseNumber", "id", "instruction", "lessonId", "updatedAt") SELECT "content", "createdAt", "exerciseNumber", "id", "instruction", "lessonId", "updatedAt" FROM "LessonExercise";
DROP TABLE "LessonExercise";
ALTER TABLE "new_LessonExercise" RENAME TO "LessonExercise";
CREATE INDEX "LessonExercise_lessonId_idx" ON "LessonExercise"("lessonId");
CREATE UNIQUE INDEX "LessonExercise_lessonId_exerciseNumber_key" ON "LessonExercise"("lessonId", "exerciseNumber");

CREATE TABLE "new_LessonProposal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "category" TEXT,
    "difficulty" TEXT,
    "targetLanguage" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "LessonProposal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_LessonProposal" ("category", "createdAt", "difficulty", "explanation", "id", "targetLanguage", "title", "updatedAt", "userId") SELECT "category", "createdAt", "difficulty", "explanation", "id", "targetLanguage", "title", "updatedAt", "userId" FROM "LessonProposal";
DROP TABLE "LessonProposal";
ALTER TABLE "new_LessonProposal" RENAME TO "LessonProposal";
CREATE INDEX "LessonProposal_userId_idx" ON "LessonProposal"("userId");

-- CreateIndex
CREATE INDEX "LessonAttempt_lessonId_idx" ON "LessonAttempt"("lessonId");

-- CreateIndex
CREATE INDEX "LessonAttempt_status_idx" ON "LessonAttempt"("status");

-- CreateIndex
CREATE UNIQUE INDEX "LessonAttempt_lessonId_attemptNumber_key" ON "LessonAttempt"("lessonId", "attemptNumber");

-- CreateIndex
CREATE INDEX "ExerciseAttempt_lessonAttemptId_idx" ON "ExerciseAttempt"("lessonAttemptId");

-- CreateIndex
CREATE INDEX "ExerciseAttempt_lessonExerciseId_idx" ON "ExerciseAttempt"("lessonExerciseId");

-- CreateIndex
CREATE UNIQUE INDEX "ExerciseAttempt_lessonAttemptId_exerciseNumber_key" ON "ExerciseAttempt"("lessonAttemptId", "exerciseNumber");

-- CreateIndex
CREATE INDEX "LessonAttemptWord_wordId_idx" ON "LessonAttemptWord"("wordId");

-- CreateIndex
CREATE INDEX "LessonAttemptWord_lessonAttemptId_idx" ON "LessonAttemptWord"("lessonAttemptId");

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
