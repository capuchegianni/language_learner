# Broadsheet Design System — Tokens & Primitive Reference

Source of truth: [frontend/src/styles/index.css](file:///home/capuchegianni/projects/language_learner/frontend/src/styles/index.css).

---

## 1. Structural Tokens (`:root`)

- **Fonts**:
  - `--font-masthead`: `'Newsreader', Georgia, ...` (headings `h1`–`h6`)
  - `--font-body` / `--font-main`: `'Source Serif 4', 'Times New Roman', ...`
  - `--font-mono`: `'JetBrains Mono', 'Courier New', monospace` (stamps, badges, code)
  - `--font-target`: `'Noto Serif KR', 'Noto Serif JP', 'Noto Serif SC', 'Noto Serif Devanagari', 'Noto Naskh Arabic', 'Nanum Myeongjo', serif` (`.target-text`, `[lang="ko"|"ja"|"zh"|"hi"|"ar"]`)
- **Scale & Spacing**:
  - Font sizes: `--font-size-3xs` (`0.75rem` / `12px`) through `--font-size-3xl` (`2.5rem` / `40px`) and `--font-size-display` (`3.5rem` / `56px`); `--font-size-sm` is `1rem` (`16px`, standardized for all form controls), `--font-size-base` is `1.125rem` (`18px`)
  - Layout width: `--page-max-width` (`1280px`) applied via `.main-content` (Settings retains `750px` and Login card retains `440px`)
  - Spacing: `--space-3xs` (`2px`), `--space-2xs` (`4px`), `--space-xs` (`8px`), `--space-sm` (`12px`), `--space-md` (`1rem`), `--space-lg` (`1.25rem`), `--space-xl` (`1.5rem`), `--space-2xl` (`2rem`), `--space-3xl` (`3rem`)
  - Borders & corners: `--border-width-hairline` (`1px`), `--border-width-regular` (`1.5px`), `--border-width-medium` (`2px`), `--border-width-heavy` (`3px`); `--radius-lg/md/sm: 0px`, `--radius-full: 9999px`
  - Control heights: `--control-height-xs` (`24px`), `sm` (`32px`), `md` (`40px`), `lg` (`48px`)
  - Motion: `--transition-instant` (`0.08s`), `--transition-fast` (`0.12s`), `--transition-normal` (`0.2s`), `--transition-smooth` (`0.35s`)
  - Z-index layers: `--z-base` (`1`), `--z-dropdown` (`10`), `--z-sticky` (`20`), `--z-banner` (`40`), `--z-modal-backdrop` (`100`), `--z-modal` (`110`), `--z-tutorial` (`500`), `--z-toast` (`900`), `--z-texture` (`9999`)

---

## 2. Theme Palettes

| Semantic Role | Token | Morning (`[data-theme="morning"]`) | Evening (`[data-theme="evening"]`) |
| :--- | :--- | :--- | :--- |
| Canvas | `--bg-dark` | `#faf8f5` | `#121215` |
| Card surface | `--bg-card` | `#ffffff` | `#1c1c23` |
| Card alt / hover | `--bg-card-alt` / `--bg-card-hover` | `#f4f0e8` / `#ffffff` | `#292936` / `#24242e` |
| Borders | `--border-color` / `--border-color-light` | `#141312` / `#e4dfd5` | `#5c5966` / `#3e3c4a` |
| Text | `--text-primary` / `--text-secondary` / `--text-muted` | `#111111` / `#33312c` / `#625d53` | `#ffffff` / `#ede9e0` / `#cbc6ba` |
| Accents | `--accent-primary` / `--accent-secondary` / `--accent-purple` | `#111111` / `#264b6e` / `#5c3558` | `#ffffff` / `#7bb5e6` / `#d199e3` |
| Semantic status | `--accent-success` / `--accent-warning` / `--accent-danger` | `#1b5e20` / `#925400` / `#8b1c1c` | `#54c259` / `#f7b038` / `#e86363` |
| Stamps (text & bg) | `--stamp-red`, `--stamp-green`, `--stamp-amber`, `--stamp-blue`, `--stamp-ink` (plus `*-bg`) | Ink & muted print tints (`0.08` alpha) | Brighter slate tints (`0.14` alpha) |
| Shadows | `--shadow-subtle`, `--shadow-press`, `--shadow-card`, `--shadow-hover`, `--shadow-float`, `--shadow-modal`, `--shadow-danger` | Solid offset press shadows | Solid offset press shadows |

---

## 3. Shared Primitive Components (`src/components/`)

Prefer reusing existing Broadsheet primitives instead of re-implementing CSS classes:
- `Button` / `IconButton` (`src/components/Button`): `.btn`, variants (`default`, `primary`, `secondary`, `danger`, `edit`, `delete`, `audio`, `note`, `empty`), sizes (`xs`, `sm`, `md`, `lg`, `null`).
- `Card` (`src/components/Card`): `.card`, `.card-alt`, `.card-framed`, `.card-pressed`, `.card-danger`, `.card-padding-none`, `.card-padding-sm`.
- `Pill` (`src/components/Pill`): `.pill`, `.pill-primary`, `.pill-success`, `.pill-warning`, `.pill-danger`.
- `Modal` (`src/components/Modal`): `.modal-overlay`, `.modal-content`, `.modal-danger`, `.modal-header`, `.modal-body`, `.modal-footer`.
- `Input` / `Textarea` / `FilterInput`, `Select`, `FilterBar`, `PageHeader`, `EmptyState`, `LoadingSpinner`, `CodeBlock`, `LessonCard`, `GradedPrimitives`, `icons/*`.
