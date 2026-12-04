# React Frontend Code Quality & Architecture Rules

All code written or modified in `frontend/` MUST adhere to the installed Vercel frontend skills (`vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`, `vercel-react-view-transitions`) and [frontend-project-conventions](../.agents/skills/frontend-project-conventions/SKILL.md).

---

## 1. Stack Scope & Primary Skills

- **Vite 8 + React 19.2.8 + React Router v7 SPA**: Ignore Next.js App Router, RSC, Server Actions, `next/dynamic`, and `next/link` sections in upstream Vercel skills.
- **View Transitions Gate**: `<ViewTransition>` and `addTransitionType` require React `19.3+`; check `frontend/package.json` before using them.

---

## 2. Type Safety & Component Contracts

- **Zero Compiler Errors**: `pnpm --filter language-learner-frontend exec tsc --noEmit` must pass with 0 errors.
- **No `any` Types**: Avoid `: any` or `as any` even though `frontend/tsconfig.json` currently has `"strict": false`.
- **Null Safety**: Guard nullable values with `?.` and `??`, and guard empty arrays with explicit empty states.
- **Props Contracts**: Export a named `<Component>Props` interface for component props; prefix boolean props with `is`/`has`/`can` when boolean flags are needed, preferring composition and explicit variants over boolean prop proliferation (`vercel-composition-patterns`).
- **React 19 APIs**: Prefer native `ref` props and `use()` over `forwardRef` and `useContext()` in new or refactored code.

---

## 3. Modularity & Directory Boundaries

- **Dedicated Page Folders**: Every routable page MUST live at `src/pages/<PageName>/index.tsx` with colocated `components/`, `hooks/`, `types.ts`, and `<PageName>.css`. Standalone `src/pages/<PageName>.tsx` files are forbidden.
- **Component Soft Cap**: Target ≤250 lines per `.tsx` component by extracting page hooks (`hooks/use<Feature>.ts`) and focused sub-components (`components/`).
- **Rule of Two**: Promote any component, hook, or type used across 2+ pages into `src/components/<Widget>/`, `src/hooks/`, or `src/types/`.
- **Boundary Hygiene**: Never import private files from another page (`../OtherPage/components/...`), and `src/components/` / `src/hooks/` must never import from `src/pages/`.
- **Avoid New Barrel Re-Exports (`bundle-barrel-imports`)**: Prefer direct imports and route-level `React.lazy` over adding new `export * from ...` barrel files.

---

## 4. State Management & Data Fetching (Axios + Hooks/Context)

- **No TanStack Query / SWR**: Server requests use the centralized Axios client in `src/services/api.ts` (`withCredentials: true` for cookie sessions) and `src/services/lesson-adapter.ts`—never call raw `axios` directly inside UI components.
- **Hook & Context Split**: Keep page async workflows in `pages/<Page>/hooks/use<Feature>.ts` and cross-cutting session/config state in `src/contexts/` (`AuthContext`, `LanguageContext`, `ExerciseReviewContext`, `TutorialContext`).
- **Async Hygiene**: Explicitly render loading, error, and empty states; clean up timers, listeners, and in-flight requests (`AbortController` / unmount guards) in `useEffect`.

---

## 5. Broadsheet Design System & Vanilla CSS

- **No Tailwind / CSS Modules / CSS-in-JS**: Style with Vanilla CSS using global tokens in `src/styles/index.css` plus colocated `<Component>.css` files with component-scoped class names.
- **Dual Editorial Themes**: Use `[data-theme="morning"]` and `[data-theme="evening"]` CSS custom properties (`--bg-dark`, `--bg-card`, `--bg-card-alt`, `--border-color`, `--text-primary`, `--stamp-*`, `--shadow-*`)—never hardcode hex colors.
- **Broadsheet Geometry & Typography**: Sharp print corners (`--radius-*: 0px`), offset press shadows (`--shadow-card`), `--font-masthead` (`Newsreader`), `--font-body` (`Source Serif 4`), `--font-mono` (`JetBrains Mono`), and `--font-target` (multi-script Noto Serif).
- **No Static Inline Styles**: Avoid `style={{ ... }}` for layout, colors, or typography; reserve inline styles for dynamic runtime measurements only.

---

## 6. Verification Checklist

Before concluding frontend work:
1. `pnpm --filter language-learner-frontend exec tsc --noEmit` (0 errors)
2. `pnpm --filter language-learner-frontend build`
3. `bash .agents/skills/frontend-project-conventions/scripts/quick-audit.sh`
