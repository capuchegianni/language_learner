#!/usr/bin/env bash
# Quick automated audit script for Language Learner NestJS backend

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKSPACE_ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
BACKEND_DIR="$WORKSPACE_ROOT/backend"

echo "========================================================"
echo "🔍 Language Learner Backend Quick Audit"
echo "========================================================"

echo ""
echo "1. Checking TypeScript Compiler Health (tsc --noEmit)..."
if (cd "$BACKEND_DIR" && pnpm exec tsc --noEmit); then
  echo "✅ TypeScript check passed with 0 errors."
else
  echo "❌ TypeScript compiler reported errors."
fi

echo ""
echo "2. Checking for large services (>300 lines, note: prompt/static templates may be expected)..."
cd "$BACKEND_DIR"
find src -name "*.service.ts" -not -path "*/generated/*" | while read -r file; do
  lines=$(wc -l < "$file")
  if [ "$lines" -gt 300 ]; then
    echo "ℹ️  Service >300 lines ($lines lines): $file"
  fi
done

echo ""
echo "3. Auditing Prisma multi-tenancy scoping (multi-line scan for queries missing userId/where)..."
UNSCOPED_CALLS=$(node -e '
const fs = require("fs");
const path = require("path");
const models = "word|rule|lesson|lessonExercise|lessonWord|setting|lessonProposal|usageRecord|userAiRestriction";
const re = new RegExp(`this\\.prisma\\.(${models})\\.(findMany|findFirst|findUnique|update|updateMany|delete|deleteMany|count)\\(([\\s\\S]{0,220})`, "g");
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && entry.name !== "generated") walk(full);
    else if (entry.isFile() && entry.name.endsWith(".ts")) {
      const content = fs.readFileSync(full, "utf8");
      let m;
      while ((m = re.exec(content)) !== null) {
        if (!/\bwhere\b\s*[:,]/.test(m[3])) {
          const line = content.slice(0, m.index).split("\n").length;
          console.log(`${full}:${line}: ${m[0].split("\n")[0].trim()}`);
        }
      }
    }
  }
}
walk("src");
')
if [ -n "$UNSCOPED_CALLS" ]; then
  echo "⚠️  Potential unscoped Prisma queries detected (no 'where:' within call):"
  echo "$UNSCOPED_CALLS"
else
  echo "✅ All Prisma calls on user-owned models include a 'where:' clause."
fi

echo ""
echo "4. Scanning for raw 'console.*' instead of NestJS Logger..."
RAW_LOGS=$(grep -rnE 'console\.(log|error|warn|info|debug)' src/ --exclude-dir=generated || true)
if [ -n "$RAW_LOGS" ]; then
  echo "⚠️  Found raw console.* usages (prefer NestJS Logger):"
  echo "$RAW_LOGS"
else
  echo "✅ No raw console.* calls found."
fi

echo ""
echo "5. Scanning for explicit 'any' outside *.d.ts..."
ANY_CALLS=$(grep -rnE ': any|as any' src/ --exclude-dir=generated --exclude='*.d.ts' || true)
if [ -n "$ANY_CALLS" ]; then
  echo "⚠️  Found explicit 'any' types:"
  echo "$ANY_CALLS"
else
  echo "✅ Zero explicit 'any' types outside *.d.ts."
fi

echo ""
echo "6. Checking NestJS DI & controller pitfalls (import type on services, double /api prefix, @IsOptional count)..."
IMPORT_TYPE_SERVICES=$(grep -rnE "import type .*Service" src/ --exclude-dir=generated || true)
if [ -n "$IMPORT_TYPE_SERVICES" ]; then
  echo "⚠️  Found 'import type' for a Service (erases DI metadata at runtime!):"
  echo "$IMPORT_TYPE_SERVICES"
else
  echo "✅ No 'import type' on injected Services."
fi

DOUBLE_API=$(grep -rnE "@Controller\(['\"]api/" src/ --exclude-dir=generated || true)
if [ -n "$DOUBLE_API" ]; then
  echo "⚠️  Found @Controller('api/...') which double-prefixes with app.setGlobalPrefix('api'):"
  echo "$DOUBLE_API"
else
  echo "✅ All @Controller() prefixes respect app.setGlobalPrefix('api')."
fi

IS_OPT_COUNT=$(grep -rn "@IsOptional()" src/ --exclude-dir=generated | wc -l)
echo "ℹ️  Found $IS_OPT_COUNT @IsOptional() usages (note: allows null unless guarded with @ValidateIf)."

echo ""
echo "========================================================"
echo "✅ Backend Quick Audit Complete."
echo "========================================================"
