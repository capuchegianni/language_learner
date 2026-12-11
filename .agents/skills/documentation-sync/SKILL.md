---
name: documentation-sync
description: >-
  Keeps repository documentation synchronized after any meaningful code,
  architecture, schema, route, dependency, config, or skill addition, edit, or
  deletion. Scans all *.md files as well as docs/, documentation/, and doc/
  folders, inspects each file's path and title to decide relevance, and updates
  affected documentation accurately. Use after finishing any non-trivial
  addition, modification, or removal in the repository.
---

# Documentation Synchronization Skill

Prevents documentation drift after code, configuration, or architecture changes by discovering documentation files across the repository, triaging them by path and title, and updating only the documents affected by your addition, edit, or deletion.

---

## When to Trigger

- **Run after**: Adding, editing, or deleting features, modules, routes, API endpoints, database models/fields, UI design tokens, dependencies, scripts, environment variables, Docker/deployment configs, or project conventions.
- **Skip when**: Making purely internal formatting/typo edits, refactoring internal helper functions with zero change to documented architecture/contracts/behavior, or when the user explicitly requests no documentation edits.

---

## Workflow

### Step 1: Discover All Documentation Targets & Titles

Scan the repository for all `.md` files and any `docs/`, `documentation/`, or `doc/` directories (excluding build artifacts, `node_modules/`, `.git/`, and third-party/vendor directories), printing each file's path alongside its top-level title:

```bash
find . \
  \( -name node_modules -o -name .git -o -name dist -o -name build -o -path "*/src/generated/*" -o -path "./.agents/skills/*" \) -prune \
  -o \( -type f -name "*.md" -o -path "*/docs/*" -o -path "*/documentation/*" -o -path "*/doc/*" \) -type f -print \
  | sort \
  | while read -r f; do
      title=$(grep -m1 -E '^#\s+' "$f" 2>/dev/null || head -n1 "$f" 2>/dev/null)
      echo "$f  ==>  ${title:-<no title>}"
    done
```

> **Note on `.agents/skills/`**: Upstream skills are pruned above to keep the scan concise; if your change alters repo-wide conventions, directory layout, or verification commands, also check `.agents/skills/*-project-conventions/SKILL.md` and `.agents/rules/*.md`.

---

### Step 2: Triage by File Path & Title

Evaluate each discovered file's **path, filename, and `# Title`** against the scope of your change before opening it in full:

| Doc Category / Path Pattern | Title / Scope Signal | Update When You Add, Edit, or Delete… |
| :--- | :--- | :--- |
| Root agent guides (`GEMINI.md`, `CLAUDE.md`, root `AGENTS.md`) | Project overview, stack, repo tree, DB schema, API/route tables, coding rules | Tech stack, directory layout, DB models, endpoints, routes, env vars, commands, or project-wide conventions. **Keep mirrored guides (e.g., `GEMINI.md` & `CLAUDE.md`) in sync.** |
| Package/area guides (`backend/AGENTS.md`, `frontend/AGENTS.md`, `<pkg>/README.md`) | Area-specific architecture & quality rules | Conventions, styling systems, state/data libraries, or verification rules inside that package. |
| Root `README.md` | Project intro, key features, quick start | User-facing features, supported stack/services, setup/Docker steps, ports, or prerequisites. |
| `docs/`, `documentation/`, `doc/` files | Topic-specific titles (e.g., `# Authentication Flow`, `# API Reference`) | Modules, endpoints, workflows, or configs matching that document's title (check `##` headings if the title alone is ambiguous). |
| Project convention skills (`.agents/skills/*-project-conventions/`) | Project overrides & verification scripts | Repo-specific rules, design tokens, or audit checks that differ from upstream skills. |

Skip files whose path and title are clearly unrelated to the change.

---

### Step 3: Edit Matched Documentation Properly

For every file selected in Step 2:

1. **Read the relevant sections** of the file first so edits match existing structure, tone, and formatting.
2. **Apply change-specific updates**:
   - **Addition**: Document new modules, routes, endpoints, schema models/fields, env vars, or commands in the appropriate table or section.
   - **Edition**: Update modified paths, signatures, libraries, design tokens, or rules in place—replace stale descriptions rather than leaving contradictory notes.
   - **Deletion**: Remove entries for deleted files, endpoints, features, env vars, or deprecated patterns so no ghost documentation remains.
3. **Stay strictly factual**: Only document file paths, symbol names, commands, endpoints, and behaviors you directly observed in the current codebase.
4. **Preserve unrelated content**: Do not rewrite or reformat untouched sections.

---

### Step 4: Verify & Report

- Verify there are no broken relative links or contradictions across mirrored files (e.g., `GEMINI.md` vs. `CLAUDE.md`).
- In your final summary, list which documentation files were updated (or checked and confirmed up-to-date).
