#!/usr/bin/env bash
# Quick automated scan for Language Learner frontend conventions & modernization signals

FRONTEND_SRC="frontend/src"

echo "=== Language Learner Frontend Quick Audit ==="
echo ""

# 1. Type check
echo "1. Running TypeScript compiler check..."
pnpm --filter language-learner-frontend exec tsc --noEmit
if [ $? -eq 0 ]; then
  echo "✅ TypeScript check passed with 0 errors."
else
  echo "❌ TypeScript compiler reported errors."
fi
echo ""

# 2. Large files (>250 lines)
echo "2. Checking for large component files (>250 lines)..."
find "$FRONTEND_SRC" -name "*.tsx" -not -path "*/node_modules/*" | while read -r file; do
  lines=$(wc -l < "$file")
  if [ "$lines" -gt 250 ]; then
    echo "⚠️  Large file ($lines lines): $file"
  fi
done
echo ""

# 3. Inline style usages
echo "3. Scanning for inline style usages (style={{ ... }})..."
inline_count=$(grep -rn "style={{" "$FRONTEND_SRC" --include="*.tsx" 2>/dev/null | wc -l)
echo "Found $inline_count inline style occurrences."
if [ "$inline_count" -gt 0 ]; then
  grep -rn "style={{" "$FRONTEND_SRC" --include="*.tsx" | head -n 10
fi
echo ""

# 4. Search for explicit 'any' types
echo "4. Scanning for explicit 'any' types (: any / as any)..."
any_count=$(grep -rn ": any\|as any" "$FRONTEND_SRC" --include="*.ts" --include="*.tsx" 2>/dev/null | wc -l)
echo "Found $any_count ': any' / 'as any' occurrences."
if [ "$any_count" -gt 0 ]; then
  grep -rn ": any\|as any" "$FRONTEND_SRC" --include="*.ts" --include="*.tsx" | head -n 10
fi
echo ""

# 5. Search for raw axios calls outside services/
echo "5. Scanning for direct axios imports outside services/..."
axios_in_components=$(grep -rn "from 'axios'" "$FRONTEND_SRC" --exclude-dir="services" --include="*.ts" --include="*.tsx" 2>/dev/null | wc -l)
if [ "$axios_in_components" -gt 0 ]; then
  echo "⚠️  Found $axios_in_components direct axios imports outside services/!"
  grep -rn "from 'axios'" "$FRONTEND_SRC" --exclude-dir="services" --include="*.ts" --include="*.tsx"
else
  echo "✅ All axios imports are centralized in services/."
fi
echo ""

# 6. Check for standalone page files (must be in subfolder/index.tsx)
echo "6. Checking for standalone page files in pages/ root..."
standalone_pages=$(find "$FRONTEND_SRC/pages" -maxdepth 1 -name "*.tsx" 2>/dev/null)
if [ -n "$standalone_pages" ]; then
  echo "⚠️  Found standalone page files that should move to <PageName>/index.tsx:"
  echo "$standalone_pages"
else
  echo "✅ All pages follow the dedicated <PageName>/index.tsx folder convention."
fi
echo ""

# 7. React 19 modernization & bundle barrel signals
echo "7. Scanning for legacy forwardRef / useContext and export * barrels..."
legacy_react=$(grep -rn "forwardRef\|useContext" "$FRONTEND_SRC" --include="*.ts" --include="*.tsx" 2>/dev/null | wc -l)
echo "Found $legacy_react forwardRef/useContext references (candidates for React 19 ref prop / use())."
barrel_count=$(grep -rn "^export \* from" "$FRONTEND_SRC" --include="*.ts" --include="*.tsx" 2>/dev/null | wc -l)
echo "Found $barrel_count 'export * from' barrel re-exports."
echo ""

echo "=== Quick Audit Complete ==="
