---
name: frontend-project-conventions
description: >-
  Project-specific architecture, directory boundaries, Broadsheet design system
  tokens, API client rules, and Vercel-skill overrides for the Language Learner
  React 19 + Vite frontend. This skill MUST be followed in priority over any
  other skill whenever there is a conflict on these points.
---

# Language Learner — Frontend Project Conventions

Use the relevant installed frontend skills as the **primary engineering standard**. Apply this skill for project-specific boundaries, styling, and stack overrides that generic skills cannot know. **Whenever any rule in this skill conflicts with another skill, this skill takes strict priority.**

---

## 1. Stack Scope & Skill Overrides

- **Vite 8 + React 19.2.8 + React Router v7 SPA**: Ignore Next.js App Router, RSC, Server Actions, `next/dynamic`, and `next/link` sections in generic React/Next.js skills.
- **No TanStack Query / SWR**: Data fetching uses the centralized Axios client in `frontend/src/services/api.ts` (`withCredentials: true` for session cookies) and domain adapters in `frontend/src/services/lesson-adapter.ts`, paired with page hooks and React Contexts (`AuthContext`, `LanguageContext`, `TutorialContext`, `ExerciseReviewContext`). Do not introduce `@tanstack/react-query` or `swr` unless explicitly requested.
- **Vanilla CSS Only**: Do not introduce Tailwind, CSS Modules, or CSS-in-JS. Use global tokens from `frontend/src/styles/index.css` plus colocated `<Component>.css` files.
- **React 19.3+ View Transitions Gate**: `frontend/package.json` currently uses `react` `19.2.8`, whereas React's `<ViewTransition>` and `addTransitionType` stabilized in React `19.3+`. Check `frontend/package.json` before using `<ViewTransition>` from `'react'`.
- **Barrel Imports**: Avoid adding new `export * from ...` barrels (especially for routes or large icon sets). When touching `src/App.tsx` or heavy pages, prefer direct imports or `React.lazy` route splitting.

---

## 2. Directory Structure & Module Boundaries

```
frontend/src/
├── components/           # Shared UI primitives (<Widget>/index.tsx + <Widget>.css)
│   ├── icons/            # Custom editorial SVG icons
│   ├── GradedPrimitives/ # Shared grading UI controls
│   └── Tutorial/         # Interactive tutorial overlay & context
├── contexts/             # Global providers (AuthContext, LanguageContext, ExerciseReviewContext)
├── hooks/                # Cross-cutting hooks (useDebounce, useClipboard, useModal, useSpeechSynthesis)
├── pages/                # Routable views — ALWAYS dedicated folders
│   └── <PageName>/
│       ├── components/   # Sub-components private to this page
│       ├── hooks/        # State/data hooks private to this page (e.g., useWordBank.ts)
│       ├── types.ts      # Page-local types
│       ├── <PageName>.css
│       └── index.tsx     # Page orchestrator
├── services/             # api.ts (Axios client) + lesson-adapter.ts
├── styles/index.css      # Broadsheet Design System tokens, reset, themes, a11y
└── types/index.ts        # Shared domain models mirroring backend Prisma/API shapes
```

### Boundary Rules
1. **Dedicated Page Folders**: Every routable page MUST live at `src/pages/<PageName>/index.tsx`. Standalone `src/pages/<PageName>.tsx` files are forbidden.
2. **Rule of Two**: Promote a component, hook, or type out of `src/pages/<PageName>/` into `src/components/`, `src/hooks/`, or `src/types/` as soon as **2 or more pages** need it.
3. **No Cross-Page Private Imports**: Never import from `../OtherPage/components/...` or `../OtherPage/hooks/...`.
4. **No Upward Shared Imports**: `src/components/` and `src/hooks/` must never import from `src/pages/`.

---

## 3. Broadsheet Design System & Styling Rules

The frontend uses **The Broadsheet Design System** (editorial print aesthetic, **not** dark glassmorphism) defined in `frontend/src/styles/index.css`:

- **Dual Themes**: `:root, [data-theme="morning"]` (warm paper `#faf8f5`, carbon ink `#111111`) and `[data-theme="evening"]` (carbon slate `#121215`, bone ink `#ffffff`). Always use CSS custom properties (`var(--bg-card)`, `var(--text-primary)`, `var(--border-color)`, `var(--stamp-red)`, etc.) rather than hardcoded hex colors.
- **Sharp Print Geometry**: `--radius-lg/md/sm: 0px` and physical offset shadows (`--shadow-subtle`, `--shadow-press`, `--shadow-card`, `--shadow-hover`).
- **Typography**: `--font-masthead` (`Newsreader`), `--font-body` (`Source Serif 4`), `--font-mono` (`JetBrains Mono`), and `--font-target` (multi-script Noto Serif stack for target languages).
- **Colocated CSS**: Import `./<Component>.css` directly in `<Component>.tsx` and scope class names to the component (e.g., `.word-card-*`, `.settings-*`).
- **No Static Inline Styles**: Do not use `style={{ ... }}` for layout, colors, or typography; reserve inline styles strictly for dynamic runtime values (e.g., computed widths or `maxWidth` prop forwarding).

See [Broadsheet Design Tokens Reference](./references/broadsheet-design-tokens.md) for the full variable and primitive class reference.

---

## 4. TypeScript, Component & Verification Standards

- **Props Contracts**: Export a named `<Component>Props` interface for component props; prefix boolean props with `is`/`has`/`can` when boolean flags are warranted (preferring composition and explicit variants over boolean prop proliferation).
- **React 19 APIs**: Prefer native `ref` props and `use()` over `forwardRef` and `useContext()` in new or refactored code.
- **Async Hygiene**: Explicitly render loading, error, and empty states, and clean up timers, listeners, and in-flight requests (`AbortController` / unmount guards) in `useEffect`.
- **Component Soft Cap**: Keep individual `.tsx` component files concise (target ≤250 lines) by extracting page hooks (`hooks/use<Feature>.ts`) and sub-components (`components/`).
- **Type Safety**: Avoid introducing `: any` or `as any` (note `tsconfig.json` currently has `"strict": false`, so enforce type cleanliness manually).
- **Required Verification**: Run before finishing frontend edits:
  ```bash
  pnpm --filter language-learner-frontend exec tsc --noEmit
  pnpm --filter language-learner-frontend build
  bash .agents/skills/frontend-project-conventions/scripts/quick-audit.sh
  ```
