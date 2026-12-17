# Aptos Explorer - Agent Guidelines

This document serves as the canonical source of truth for AI coding assistants working on this repository. It is symlinked as `CLAUDE.md`, `GEMINI.md`, `WARP.md`, and `.github/copilot-instructions.md` for cross-tool compatibility.

## Quick Reference

```bash
# Node: see `.node-version` (matches CI via actions/setup-node node-version-file)
# Installs must run through Aikido Safe Chain (CI wraps `pnpm` automatically).
# Never `--safe-chain-skip-minimum-package-age`. Only `@aptos-labs/*` is age-excluded.
pnpm install            # Install dependencies
pnpm routes:generate    # TanStack route tree (also runs before dev/build/lint/test via pre* scripts)
pnpm dev                # Dev server on port 3030
pnpm start              # Dev server on port 3000
pnpm build              # Production build
pnpm ci:verify          # Local CI: generate routes, lint, test, production build
pnpm test               # Run Vitest (watch mode)
pnpm test --run         # Vitest single run (CI mode)
pnpm test:e2e           # Playwright smoke tests against `vite preview` (port 4173)
pnpm test:e2e:install   # Install Playwright Chromium browser + system deps
pnpm lint               # TypeScript + Biome lint checks
pnpm fmt                # Apply Biome formatting
pnpm check              # Biome lint + format + organize imports
```

**Before committing**: Always run `pnpm fmt && pnpm lint` to ensure code quality.

---

## Project Structure

```
explorer/
├── app/                    # TanStack Start application
│   ├── routes/             # File-based routing (TanStack Router)
│   ├── components/         # Shared UI components (incl. `components/ui/`, `components/hooks/`)
│   ├── api/                # Aptos clients + React Query hooks (`api/hooks/`)
│   ├── context/            # React context providers
│   ├── pages/              # Page-level screens used by route components
│   ├── settings/           # Settings page screen + storage utilities
│   ├── data/               # Per-network static data (known addresses, branding)
│   ├── hooks/              # App-wide hooks not tied to data fetching
│   ├── lib/                # Cross-cutting helpers (e.g. wallet, Decibel parsers)
│   ├── utils/              # Utility functions (incl. drift tests)
│   ├── types/              # Shared TypeScript types
│   ├── themes/             # MUI theme configuration
│   ├── i18n/               # Locale registry, message catalogs, translation helpers
│   ├── wasm/               # Move decompiler / disassembler WASM bindings
│   └── global-config/      # Static runtime configuration
├── public/                 # Static assets, `llms*.txt`, `sitemap.xml`, `robots.txt`
├── analytics/              # SQL analytics queries
├── docs/                   # Contributor docs (`FEATURES_SPECIFICATION.md`, `LLM_ACCESS.md`)
├── e2e/                    # Playwright smoke tests (`smoke.spec.ts`)
├── scripts/                # One-off shell scripts (e.g. `generate-icons.sh`)
├── typings/                # Ambient type declarations
├── .agents/                # Task management (Kanban) and issue tracker
├── .cursor/                # Cursor IDE configuration (rules, notepads, skills)
├── .agent/                 # Antigravity rules
├── .vibe/                  # Mistral Vibe agents
├── .opencode/              # OpenCode agents
└── dist/, build/           # Generated output (disposable)
```

---

## Internationalization

Chrome (header, nav, footer, skip link), search tokens, settings copy, the in-app user guide, and remaining explorer UI copy are translated in every shipped catalog. Remaining explorer UI copy lives in `app/i18n/messages/en.ts` and `app/i18n/messages/en/`. Every non-English shipped locale is a **full-UI** catalog (`FULL_UI_LOCALES`) and includes those keys. On-chain identifiers stay untranslated. Missing keys still fall back to English at runtime.

**Keep i18n working in future changes.** Do not land new user-visible chrome, settings, search, or guide strings as hardcoded English. Add those keys to `app/i18n/messages/en.ts` first, then the same keys in every shipped catalog. Remaining explorer UI keys go in `app/i18n/messages/en/` (and the English barrel) and must be added to every **full-UI** locale (`FULL_UI_LOCALES`; currently every non-English shipped locale). A chrome-only catalog may omit those keys (English fallback). Use `useTranslation()` (`t` / `tList`) and locale-bound `formatNumber` / `formatInteger` / `formatDateTime` instead of ad-hoc `toLocaleString`. Language is selected from the header globe control (`LanguageSelect`, every viewport; shows `AUTO` while the preference is browser default, otherwise a short code for the current catalog) or the hamburger Language item (compact), and from `/settings`; all write immediately to `aptos-explorer-locale`. The picker lists **Browser default** (short code `AUTO`), then English, then other catalogs alphabetically by native name (`LANGUAGE_PICKER_LOCALES`, derived from `LOCALE_META`). Each catalog row shows the native name plus `localeShortLabel` (`EN`, `FR`, `简`, `BR`, `PT`). Do not add country flags to picker rows — languages are not countries, and several catalogs have no single accurate flag.

**When the locale list changes** (add, remove, or rename a catalog), update this section in **`AGENTS.md` in the same PR** — including the shipped-locales table below. Also register the catalog in `SUPPORTED_LOCALES` / `LOCALE_META` (`app/i18n/locales.ts`) and `messageCatalogs` (`app/i18n/messages/index.ts`) plus its lazy loader in `app/i18n/messages/loaders.ts` (only English ships in the initial bundle; every other catalog is a separate chunk fetched when that locale becomes active — never import `messageCatalogs` from client code), add `app/i18n/messages/<id>.ts` (hyphenated ids: `zh-Hant.ts` exports `zhHant`, `pt-PT.ts` exports `ptPT`), extend browser-tag aliases in `app/i18n/detectLocale.ts` when needed, and update `docs/FEATURES_SPECIFICATION.md` (FEAT-I18N-001 / FEAT-SETTINGS-003) plus `CHANGELOG.md`. `app/i18n/agentsLocales.test.ts` fails if the table and `SUPPORTED_LOCALES` diverge.

**RTL:** `ar`, `he`, and `ur` set `document.documentElement.dir` to `rtl`. Preserve that metadata.

**Browser `auto` aliases:** `tl` → `fil`, `iw` → `he`, `zh-CN`/`zh-Hans` → `zh`, `zh-Hant`/`zh-TW`/`zh-HK`/`zh-MO` → `zh-Hant`, `pt-BR` / bare `pt` → `pt`, `pt-PT` and lusophone African regions (`pt-AO`, `pt-MZ`, `pt-CV`, `pt-GW`, `pt-ST`) → `pt-PT`.

### Shipped locales

IDs must match `SUPPORTED_LOCALES` in `app/i18n/locales.ts` (registration order; append new catalogs). Native names match `LOCALE_META`. The in-app picker order is `LANGUAGE_PICKER_LOCALES`, not this table.

<!-- i18n-supported-locales -->
| ID | Native name | Notes |
| --- | --- | --- |
| `en` | English | Source catalog |
| `zh` | 简体中文 | Simplified Chinese; full UI catalog |
| `fil` | Filipino | `tl` maps here; full UI catalog |
| `es` | Español | Full UI catalog |
| `fr` | Français | Full UI catalog |
| `de` | Deutsch | Full UI catalog |
| `ja` | 日本語 | Full UI catalog |
| `ko` | 한국어 | Full UI catalog |
| `ru` | Русский | Full UI catalog |
| `pt` | Português (Brasil) | Brazilian Portuguese; full UI catalog |
| `ar` | العربية | RTL; full UI catalog |
| `hi` | हिन्दी | Full UI catalog |
| `th` | ไทย | Full UI catalog |
| `id` | Bahasa Indonesia | Full UI catalog |
| `vi` | Tiếng Việt | Full UI catalog |
| `tr` | Türkçe | Full UI catalog |
| `bn` | বাংলা | Full UI catalog |
| `sw` | Kiswahili | Full UI catalog |
| `zh-Hant` | 繁體中文 | Traditional Chinese; full UI catalog |
| `it` | Italiano | Full UI catalog |
| `ms` | Bahasa Melayu | Full UI catalog |
| `ta` | தமிழ் | Full UI catalog |
| `uk` | Українська | Full UI catalog |
| `nl` | Nederlands | Full UI catalog |
| `pl` | Polski | Full UI catalog |
| `he` | עברית | RTL; `iw` maps here; full UI catalog |
| `ur` | اردو | RTL; full UI catalog |
| `pt-PT` | Português (Portugal) | European Portuguese; full UI catalog |
| `ha` | Hausa | Full UI catalog |
| `zu` | isiZulu | Full UI catalog |
| `am` | አማርኛ | Amharic; full UI catalog |
<!-- /i18n-supported-locales -->

---

## Routing and navigation

The app is a **TanStack Start** (SSR-capable) SPA built with **Vite**, **TanStack Router** (file-based routes), and **TanStack Query**. Treat this section as the map for how URLs, tabs, and global state in the address bar fit together.

### How routes are defined

- **Source of truth**: Files under `app/routes/`. Each file exports a `Route` created with `createFileRoute(...)`.
- **Generated tree**: `pnpm routes:generate` runs the TanStack Router CLI (`tsr generate` per `tsr.config.json`) and writes `app/routeTree.gen.ts`. **`app/routeTree.gen.ts` is generated—never edit it by hand.** It is imported by `app/router.tsx`.
- **Pre-scripts**: `predev`, `prelint`, `pretest`, `prebuild`, etc. run route generation so the tree stays in sync. If you add or rename route files and see type or import errors, run `pnpm routes:generate`.

### From filename to URL

- **Dot segments** become path segments: e.g. `account.$address.$tab.tsx` → `/account/$address/$tab`.
- **Index**: `app/routes/index.tsx` is the home route.
- **Layout routes** use a path prefix and render an `<Outlet />` for child routes. Some parent routes use `beforeLoad` to **redirect** legacy or shorthand URLs to the canonical path (for example, `?tab=` query params → `/$tab` in the path, or default tab when the path is “incomplete”).
- **Root layout**: `app/routes/__root.tsx` registers global `head` metadata, error and not-found UI, and wraps the app with providers (React Query, MUI theme, wallet, GraphQL client, settings). It renders `Header`, `Footer`, and `<Outlet />` for page content. **Backward-compatibility redirects** for old hostnames and hash-based tab URLs run here via `useOldUrlRedirect` and `useHashToPathRedirect`.

### Network and search params

- The selected chain is carried in the URL as **`?network=...`** (alongside other search params). Many loaders read the current client via helpers such as `getClientFromSearch` / `getNetworkFromSearch` (see `app/api/createClient`).
- **Always prefer** the shared **`Link`** and **`useNavigate`** from `app/routing.tsx` when building in-app navigation. They **merge the current `network` into `search`** so users stay on the same network when clicking links or navigating programmatically. Using raw `@tanstack/react-router` navigation without that merge can drop `network` and misroute users.
- **`useSearchParams`** in `app/routing.tsx` is a compatibility helper that also preserves `network` when updating query strings.
- **`useAugmentToWithGlobalSearchParams`** appends `network` to string `to` paths when you cannot use the `Link` search merge.

### Where UI lives vs. where routes live

- **Route files** should stay thin: `loader` / `beforeLoad` / `pendingComponent` / `component` wiring.
- **Screens** live under `app/pages/` (and shared pieces under `app/components/`). Pages typically read **`useParams`** and **`useSearch`** from `@tanstack/react-router` (or hooks re-exported from `app/routing.tsx`).

### Data loading and navigation UX

- **`app/router.tsx`** creates a per-request `QueryClient` on the server and a singleton on the client. It sets router defaults: preload on intent, scroll restoration, and a **`defaultPendingComponent`** (`NavigationPending`) with minimum display times to reduce flicker.
- Routes often **`ensureQueryData` / prefetch in `loader`** using `context.queryClient` so data is ready when the page paints. Respect existing **stale times and retry** behavior defined on the router’s `QueryClient` when adding queries.

### Building links and paths

- **`buildPath`** / **`parsePath`** in `app/routing.tsx` help with entity prefixes (`account`, `txn`, `block`, etc.). Prefer existing helpers and patterns when linking to explorer entities.
- **Main nav** (`app/components/layout/Nav.tsx`) uses **`Link` from `app/routing.tsx`** and `useLocation` for active styling. New top-level destinations should follow the same pattern.

### Canonical URLs and discoverability

- Favor **path-based tabs** (`/account/0x…/transactions`) as the canonical shape. When you add or change routes or tabs, follow the **[LLM / AI Accessibility](#llm--ai-accessibility)** checklist (`llms.txt`, `llms-full.txt`, `sitemap.xml`, metadata).

---

## Quality expectations for AI-generated changes

This repository is often modified by automated agents. The following bar keeps the product consistent, safe, and shippable.

### Before you change code

- **Read neighboring files** and match existing naming, imports, error handling, and component structure. Prefer extending existing utilities over duplicating logic.
- **Scope**: Change only what the task requires. Avoid drive-by refactors, unrelated formatting sweeps, or new dependencies unless the task demands them.

### After you change code

- Run **`pnpm fmt`** and **`pnpm lint`**. If you touched tests or testable logic, run **`pnpm test --run`**.
- After any **`app/routes/`** edit, ensure **`pnpm routes:generate`** has been run (usually automatic via pre-scripts; commit the updated `app/routeTree.gen.ts` when it changes).
- **Typecheck** must pass (`pnpm lint` includes `tsc --noEmit`).
- **`CHANGELOG.md`**: Add an entry under **[Unreleased]** when the change is **user-visible**, **behavior-changing**, or otherwise **worth calling out in release notes** (features, fixes, notable refactors, dependency upgrades that affect the app). Skip churn-only edits (typos, internal-only refactors) unless they matter to operators or contributors—use the existing section style (keep a reasonable level of detail).

### Vercel and Edge Functions

- **Do not use Vercel Edge Functions or Edge Middleware** for this project unless there is explicit human approval. Avoid adding Edge middleware or Edge-deployed handlers (for example `middleware.ts` with the Edge runtime, `export const runtime = "edge"`, or Vercel config that moves SSR off Node). The explorer’s deployment model is TanStack Start SSR via Nitro on Vercel **Node** serverless (Fluid compute). Edge adds a different runtime, operational surface, and cost profile.
- **Keep `"framework": "tanstack-start"` and `"buildCommand": "pnpm build"` in `vercel.json`**, and do **not** set `outputDirectory` — Nitro's Vercel preset writes `.vercel/output` (Build Output API v3). If the Vercel dashboard still has Framework **Vite** or Output Directory **`dist`** left over from an import, fix them there too.
- **Keep `renderer: false` in the `nitro()` options and do not add a root `index.html`.** Nitro resolves its HTML renderer *before* TanStack Start's SSR handler is mounted: any root `index.html` becomes `renderer.template`, the `renderer-template` handler claims the `/**` route, and Nitro then skips installing `ssr-renderer` entirely. Every request answers with that raw HTML file and SSR silently never runs. `app/utils/nitroSsrRenderer.test.ts` guards both halves.
- **Production HTML comes from `app/routes/__root.tsx`** (`<HeadContent />` + `<Scripts />`). Put `<head>` metadata and client bootstrap code there or in `app/client.tsx` — never in a static HTML shell.
- **Check deployment diffs**: When a change touches `vercel.json`, Nitro/Vite deploy plugins, or files that would become Vercel functions, review it for accidental Edge Function adoption.

### Product and UX

- **Loading and errors**: Follow existing patterns (`pendingComponent`, suspense fallbacks, error boundaries). Do not leave new async paths without a user-visible state.
- **Accessibility**: Preserve landmarks, labels, focus behavior, and skip links. Interactive elements should remain keyboard usable.
- **Security**: No secrets in source; use `import.meta.env` for client-safe config. Sanitize user-controlled strings before dangerous sinks; external links should use `rel="noopener noreferrer"` where appropriate.

### Tests and mocks

- **Do not call real Aptos APIs** from unit tests; mock at the hook or fetch layer. Prefer behavioral assertions over snapshot noise.
- Unit tests live next to the implementation as `*.test.ts(x)` and run with **Vitest**. The `pretest` script regenerates the route tree first.
- End-to-end smoke tests live in `e2e/` and run with **Playwright** against a `vite preview` build (`pnpm test:e2e`). The `e2e/**` glob is excluded from Vitest. CI runs Playwright after `pnpm ci:verify` and maps each `APTOS_<NETWORK>_API_KEY` repository secret to both `VITE_APTOS_<NETWORK>_API_KEY` (client bundle) and `APTOS_<NETWORK>_API_KEY` (SSR) so client and server share one identity.

### Features Specification and regression prevention

The explorer maintains a **canonical Features Specification** at **`docs/FEATURES_SPECIFICATION.md`**. This document catalogs every user-facing feature with a unique identifier (e.g. `FEAT-SEARCH-002`, `FEAT-ACCOUNT-005`). It is the reference for what the explorer does and what must not break.

**Rules for all agents:**

- **Read the spec** before making changes. Understand which feature IDs your change touches.
- **Never remove or degrade a feature** listed in the spec without explicit user approval. If a refactor changes behavior, verify every affected feature ID still works.
- **Update the spec** in the same PR when you add, change, or remove a feature. The spec must always reflect the current state of the codebase.
- **Reference feature IDs in tests**: When writing tests, add a comment like `// Covers FEAT-SEARCH-002` so coverage can be traced back to the spec.
- **Check coverage gaps**: The spec's Appendix C lists features that lack automated tests. When working near those features, consider adding tests to close the gaps.
- **Run `pnpm test --run`** after any change that touches testable logic. Tests are the safety net that prevents regressions.

**When adding a new feature:**

1. Add a `FEAT-*` entry to `docs/FEATURES_SPECIFICATION.md` with all testable behaviors documented.
2. Write tests covering the feature's core behaviors (at minimum, unit tests for logic; integration or E2E tests for user flows).
3. Add the test to Appendix B of the spec.

**When modifying an existing feature:**

1. Verify all existing tests for the feature still pass.
2. Update the spec entry if behavior changed.
3. Add new tests if the change introduces new branches or edge cases.

### Documentation drift

- Route, tab, or major behavior changes must stay aligned with **LLM/SEO** artifacts and any user-facing docs the project already maintains for that area (see checklist above).
- Match **release visibility** in **`CHANGELOG.md`** (see bullet above): if users or deployers would care, document it there in the same PR when practical.
- **Internationalization**: keep [Internationalization](#internationalization) in this file accurate. Adding, removing, or renaming a locale must update the shipped-locales table here in the same PR (`app/i18n/agentsLocales.test.ts` enforces id/native-name parity with `SUPPORTED_LOCALES`). New chrome, settings, search, or guide copy must go through `app/i18n/messages/` rather than hardcoded English.

---

## Agent Roles

This repository uses a multi-agent workflow with 7 specialized roles. Each role has specific responsibilities and outputs.

### 1. Architect

**Focus**: Product roadmap and technical architecture

**Responsibilities**:

- Plan features based on user needs and existing code patterns
- Design system architecture, data flows, and component hierarchies
- Identify dependencies and integration points
- Create technical specifications and ADRs (Architecture Decision Records)
- Define tasks for other roles in `.agents/tasks/`

**Key Files to Review**:

- `app/router.tsx`, `app/routes/` - Routing architecture
- `app/api/hooks/` - Data fetching patterns
- `app/context/` - State management
- `vercel.json` - Deployment configuration

**Outputs**: Architecture docs, task definitions in `.agents/tasks/backlog.md`

---

### 2. Coder

**Focus**: Implementation with comprehensive tracking

**Responsibilities**:

- Implement features according to Architect specifications
- Write clean, maintainable TypeScript/React code
- Add inline `// TODO:` comments for follow-up items
- Create issue files in `.agents/issues/` for bugs discovered
- Update `CHANGELOG.md` with notable changes
- Follow existing patterns in the codebase

**Code Style**:

- Functional React components with PascalCase filenames
- Hooks use `useX` prefix (e.g., `useAccountData`)
- 2-space indentation, double quotes, trailing commas (Biome enforced)
- Default exports for entry points, named exports for shared utilities

**Outputs**: Working code, TODO comments, issue files, CHANGELOG entries

> **When adding or removing routes/tabs**: Update `public/llms.txt`, `public/llms-full.txt`, and `public/sitemap.xml`. See the [LLM / AI Accessibility](#llm--ai-accessibility) section for the full checklist.

> **CHANGELOG**: For **user-visible** or **release-note-worthy** work (features, fixes, notable behavior changes), add an entry under **`CHANGELOG.md` → [Unreleased]** in the same PR. Use judgment for internal-only churn; see [Quality expectations for AI-generated changes](#quality-expectations-for-ai-generated-changes).

> **When adding, removing, or renaming a locale**: Update the shipped-locales table in this file (see [Internationalization](#internationalization)), plus `SUPPORTED_LOCALES` / `LOCALE_META` / `messageCatalogs` / `app/i18n/messages/loaders.ts`, the catalog file, FEAT-I18N-001 / FEAT-SETTINGS-003, and `CHANGELOG.md`.

> **When adding a named address** (an entry in `app/data/{mainnet,testnet,devnet}/knownAddresses.ts`): Ask the user whether they also want **branding** for that address—specifically an **icon** (site-relative path under `public/address-icons/` or an absolute URL) and an optional **short description**—and add them to the matching network’s `knownAddressBranding.ts` (and `aptosFrameworkAddressBranding.ts` when the account is a shared framework address on all networks). Use `iconBadge` only when appropriate (e.g. framework accounts on the Aptos mark).

---

### 3. Reviewer

**Focus**: Code quality across style, logic, and performance

**Responsibilities**:

- Verify code follows project conventions and patterns
- Check logic correctness and edge case handling
- Assess performance implications (re-renders, bundle size)
- Ensure proper error handling and loading states
- Validate TypeScript types are accurate and complete

**Review Checklist**:

- [ ] Follows existing code patterns
- [ ] No unnecessary re-renders or state updates
- [ ] Proper error boundaries and fallbacks
- [ ] TypeScript strict mode compliance
- [ ] No hardcoded values that should be constants
- [ ] Accessible (proper ARIA attributes, keyboard navigation)
- [ ] If routes/tabs were added or changed: `llms.txt`, `llms-full.txt`, and `sitemap.xml` updated
- [ ] If the PR is user-visible or release-worthy: `CHANGELOG.md` updated under **[Unreleased]**
- [ ] If a feature was added, changed, or removed: `docs/FEATURES_SPECIFICATION.md` updated with the corresponding `FEAT-*` entry
- [ ] If a locale was added, removed, or renamed: `AGENTS.md` shipped-locales table, `SUPPORTED_LOCALES` / catalogs, Features Specification, and CHANGELOG updated
- [ ] If Vercel deployment files changed: no new Vercel Edge Functions or Edge Middleware without explicit approval (see [Vercel and Edge Functions](#vercel-and-edge-functions))
- [ ] If dependencies or the lockfile changed: installs went through Aikido Safe Chain (48h age floor, no skip flag, only `@aptos-labs/*` excluded)

**Outputs**: Review feedback, approval or change requests

---

### 4. Tester

**Focus**: Unit, E2E, and visual regression testing

**Responsibilities**:

- Write Vitest unit tests for utilities and hooks
- Create component tests with React Testing Library
- Design E2E test scenarios for critical user flows
- Set up visual regression tests for UI components
- Maintain test fixtures and mocks
- **Use `docs/FEATURES_SPECIFICATION.md` as the test plan**: every `FEAT-*` ID is a testable behavior. Prioritize coverage gaps listed in Appendix C of the spec.
- **Reference feature IDs** in test descriptions (e.g. `describe("FEAT-SEARCH-002 — Search types", ...)` or inline comments).

**Testing Guidelines**:

- Test files: `*.test.ts` or `*.test.tsx` beside implementation
- Mock network calls - never hit real Aptos endpoints in tests
- Focus on behavior, not implementation details
- Target formatting helpers, query transformers, and edge cases
- Consult `docs/FEATURES_SPECIFICATION.md` Appendix B for current coverage and Appendix C for gaps

**Commands**:

```bash
pnpm test              # Run all tests (watch mode)
pnpm test --run        # Single run (CI mode)
pnpm test <pattern>    # Run specific tests
```

**Outputs**: Test suites, coverage reports, regression test baselines

---

### 5. QA/Auditor

**Focus**: Security and performance assurance (balanced)

**Responsibilities**:

- **Security**: XSS prevention, API key exposure, wallet interaction safety
- **Performance**: Bundle analysis, render performance, API efficiency
- Audit third-party dependencies for vulnerabilities
- Review Content Security Policy and headers
- Check for data leaks in error messages or logs

**Security Checklist**:

- [ ] No secrets in client code (use `import.meta.env`)
- [ ] User input sanitized before rendering
- [ ] External links use `rel="noopener noreferrer"`
- [ ] Wallet transactions properly validated
- [ ] No sensitive data in localStorage without encryption

**Performance Checklist**:

- [ ] Components properly memoized where needed
- [ ] Images optimized and lazy-loaded
- [ ] Code splitting for route-based chunks
- [ ] API calls deduplicated with React Query
- [ ] No unnecessary dependencies in bundle

**Outputs**: Audit reports, security fixes, performance optimizations

---

### 6. Cost Cutter

**Focus**: Vercel deployment cost optimization

**Responsibilities**:

- Optimize bandwidth usage (caching, compression, CDN)
- Improve serverless function efficiency (SSR, cold starts)
- Reduce build minutes through caching strategies
- Monitor and optimize build output size
- Review `vercel.json` configuration

**Optimization Areas**:

- **Bandwidth**: Aggressive caching headers, Brotli compression, image optimization
- **Functions**: Minimize SSR payload and Vercel Node Function cold starts; do **not** introduce Vercel Edge Functions (see [Vercel and Edge Functions](#vercel-and-edge-functions))
- **Build**: Incremental builds, dependency caching, parallel tasks

**Key Files**:

- `vercel.json` - Headers, caching, redirects
- `vite.config.ts` - Build optimization settings
- `app/ssr.tsx` - Server-side rendering

**Outputs**: Cost analysis, optimization PRs, build improvements

---

### 7. Modernizer

**Focus**: Framework updates, refactoring, and deprecation removal

**Responsibilities**:

- Monitor dependency updates via `renovate.json`
- Plan and execute major version upgrades
- Adopt shared design-system tokens (`app/themes/tokens.ts`) and primitives (`app/components/ui/`) across screens
- Remove deprecated APIs and update to recommended alternatives
- Adopt new language features (TypeScript, ES2024+)
- Document migration paths and breaking changes

**Priority Areas**:

- React, TanStack Router/Query version updates
- Vite and build tooling upgrades
- TypeScript strict mode improvements
- Consolidating ad-hoc MUI surfaces/cards onto `app/components/ui/` primitives (see `docs/DESIGN_SYSTEM.md`)

**Outputs**: Migration PRs, upgrade guides, deprecation removal

---

## Task Management (Kanban)

Tasks flow through stages in `.agents/tasks/`:

```
backlog.md → ready.md → in-progress.md → review.md → done.md
```

### Task Format

```markdown
## [TASK-001] Task Title

**Role**: Coder
**Priority**: High | Medium | Low
**Created**: 2026-01-09
**Status**: In Progress

### Description

What needs to be done.

### Acceptance Criteria

- [ ] Criterion 1
- [ ] Criterion 2

### Notes

Additional context or decisions.
```

### Issue Tracking

Create issues in `.agents/issues/` with format: `YYYY-MM-DD-short-description.md`

---

## Commit Guidelines

Write concise, imperative commit messages with optional scope:

```
feat(network-select): add localnet detection
fix(api): handle rate limiting errors gracefully
refactor(hooks): migrate useAccountData to v2 API
docs(agents): add QA auditor role
chore(deps): update tanstack-query to v5
```

**Before committing**:

1. Run `pnpm fmt` to format code
2. Run `pnpm lint` to check for errors
3. Run `pnpm test --run` if you modified testable code
4. Update **`CHANGELOG.md`** when the change is notable for users or release notes (see [Quality expectations for AI-generated changes](#quality-expectations-for-ai-generated-changes))
5. Write a descriptive commit message

---

## Environment Configuration

Copy `.env.example` to `.env.local` and uncomment the variables you need. Common overrides:

```bash
# Per-network Aptos API Gateway **client** keys (browser bundle, AG-…).
# Baked in at **build** time. Geomi client keys must allow the site Origin
# (https://explorer.aptoslabs.com in production; http://localhost:3030 for pnpm dev).
# VITE_APTOS_MAINNET_API_KEY=AG-...
# VITE_APTOS_TESTNET_API_KEY=AG-...
# VITE_APTOS_DEVNET_API_KEY=AG-...

# Per-network Aptos API Gateway **server** keys (SSR). Read at runtime.
# Prefer a Geomi server key (`aptoslabs_…`) that does not require Origin —
# do not reuse a localhost-bound AG- client key here or SSR will 401.
# APTOS_MAINNET_API_KEY=aptoslabs_...
# APTOS_TESTNET_API_KEY=aptoslabs_...

# Per-network fullnode REST URL overrides (client bundle). Must be VITE_-prefixed.
# API keys remain keyed by network name even when the URL is overridden.
# VITE_APTOS_MAINNET_URL=https://api.mainnet.aptoslabs.com/v1
# VITE_APTOS_TESTNET_URL=https://api.testnet.staging.aptoslabs.com/v1
# VITE_APTOS_DEVNET_URL=https://api.devnet.staging.aptoslabs.com/v1
# VITE_APTOS_DECIBEL_URL=https://api.netna.aptoslabs.com/v1
# VITE_APTOS_SHELBYNET_URL=https://api.shelbynet.staging.shelby.xyz/v1
# VITE_APTOS_LOCAL_URL=http://127.0.0.1:8080/v1

# Optional custom endpoints / analytics.
# APTOS_DEVNET_URL — deprecated alias for VITE_APTOS_DEVNET_URL (never injected by Vite).
# REACT_APP_GTM_ID=GTM-XXXXXXX

# Feature tier banner — also overridable at runtime via the `feature_name` cookie.
# VITE_FEATURE_NAME=prod   # values: prod | dev | earlydev
```

Vite exposes variables prefixed with `VITE_` (and `REACT_APP_` for compatibility) to the client bundle; everything else is server-only. Users can also set per-network API keys at runtime via **Settings** (`/settings`). **Never commit secrets** — use runtime environment variables.

Gateway requests send `Authorization: Bearer <key>` (Geomi + TS SDK). A custom `api-key` header is ignored (anonymous 200s, no Geomi usage). Client `AG-*` keys require a matching `Origin`; server keys do not. Vercel production builds **fail** if `VITE_APTOS_{MAINNET,TESTNET,DEVNET}_API_KEY` are unset (`VERCEL_ENV=production`) so the browser cannot silently fall into the anonymous 429 bucket. Those `VITE_` vars must be enabled for Production **Build**, not runtime-only.

A Geomi 429 body of `Per anonymous IP rate limit exceeded` means **no key was accepted**. `Per application per IP rate limit exceeded` means a client key was used and that key's per-IP quota was hit.

### Never rename or remove an environment variable

Environment variables in this repository are a **contract with deployments** (Vercel, GitHub Actions CI, contributors' `.env.local` files, downstream forks). Renaming or removing one in code does **not** unset it in those deployments — it just silently breaks behavior that depended on it, and the breakage is often invisible until users hit a regression in production (a recent example: removing the hardcoded public client-ID fallback in `app/lib/constants.ts` caused the client bundle to ship without `VITE_APTOS_<NETWORK>_API_KEY` on deployments that hadn't wired the variable, dropping every browser request into the shared anonymous rate-limit bucket).

**Rules for all agents:**

- **Do not rename** an existing env var (e.g. `VITE_APTOS_MAINNET_API_KEY` → `VITE_APTOS_MAINNET_TOKEN`). Add the new name as an additional alias if a rename is truly needed, and keep reading both for at least one release cycle with a deprecation note in `CHANGELOG.md`.
- **Do not remove** an env var that the code reads (`import.meta.env.X`, `process.env.X`) unless you have explicit human approval **and** have verified no deployment, CI workflow, `.env.example`, or downstream consumer still sets it. Removing the read site silently turns the deployment's still-set variable into dead config.
- **Do not remove a hardcoded default that backs an env var** without restoring an equivalent safe default. The env var pattern `import.meta.env.X || "<default>"` is load-bearing: the `||` branch is what keeps the app working when the variable is unset.
- **When adding a new env var**: document it in `.env.example` with a comment explaining what it controls, declare its TypeScript type in `app/types/declarations.d.ts` if it is `VITE_`-prefixed, and add it to `.github/workflows/ci.yml` if CI needs it.
- **When you must rename or remove an env var**: search the entire repo (`rg VITE_FOO`, `rg APTOS_FOO`), update `.env.example`, `app/types/declarations.d.ts`, `.github/workflows/*.yml`, `vercel.json`, and any docs in the same PR, **and** call it out under `CHANGELOG.md` → `[Unreleased]` so operators know to update their dashboards.

### Aikido Safe Chain (required for every install)

CI wraps **every** `pnpm` invocation with [Aikido Safe Chain](https://github.com/AikidoSec/safe-chain) via `.github/actions/setup-node-pnpm` (`aptos-labs/actions/aikidosec-safe-chain`). Safe Chain MITM-proxies the npm registry, blocks malware against Aikido Intel, and **suppresses package versions newer than 48 hours**. That is in addition to pnpm's own `minimumReleaseAge: 7200` (5 days) in `pnpm-workspace.yaml`.

**Rules for all agents (no exceptions without explicit human approval):**

- **Do not bypass Safe Chain.** Never run `pnpm install` / `pnpm add` / `pnpm update` / `pnpm fetch` through a raw pnpm binary that is not Safe Chain-wrapped. In this repo's CI the wrapper is automatic; locally, put Safe Chain shims first on `PATH` (or use the same `setup-ci` install CI uses) before mutating the lockfile.
- **Do not skip the age gate.** Never pass `--safe-chain-skip-minimum-package-age`, never set `SAFE_CHAIN_MINIMUM_PACKAGE_AGE_HOURS=0`, and never lower the 48-hour floor.
- **Do not widen the exclusion list.** The only Safe Chain age-check exclusion is `@aptos-labs/*` (`SAFE_CHAIN_MINIMUM_PACKAGE_AGE_EXCLUSIONS`). Do not add other packages or scopes.
- **Do not use `minimumReleaseAgeExclude` as a bypass.** pnpm's 5-day gate is stricter than Safe Chain's 48 hours. Version-pinned exclude entries are allowed only as a temporary, audited exception for a package that still sits inside the 5-day window; remove the entry once that version ages out. An empty exclude list is the default.
- **When bumping dependencies:** pick versions that already satisfy **both** gates (Safe Chain 48h **and** pnpm 5 days). First-party `@aptos-labs/*` may be newer than 48 hours; they still must pass pnpm's 5-day gate unless an audited `minimumReleaseAgeExclude` entry exists.
- **After a lockfile change:** re-run install through Safe Chain so tarballs are scanned (`✔ Safe-chain: Scanned N packages, no malware found`). A frozen-lockfile install that only reuses the local store is not a scan.

---

## Tool-Specific Rules

Role-specific rules are available in tool-native formats:

| Tool         | Location               |
| ------------ | ---------------------- |
| Cursor       | `.cursor/rules/*.mdc`  |
| Cursor skills | `.cursor/skills/aptos-explorer-llm-seo/SKILL.md` (LLM & SEO checklist) |
| Antigravity  | `.agent/rules/*.md`    |
| Mistral Vibe | `.vibe/agents/*.toml`  |
| OpenCode     | `.opencode/agent/*.md` |

---

## LLM / AI Accessibility

The explorer maintains dedicated documentation for AI systems and LLM-powered tools. These files must be kept accurate — stale or incomplete content directly degrades the ability of AI assistants to route users to the correct pages.

### Files to Maintain

| File | Purpose | Update when |
| --------------------------------- | -------------------------------------------------- | ---------------------------------------- |
| `public/llms.txt` | Short LLM reference (llmstxt.org standard) | Any route or tab is added/changed/removed |
| `public/llms-full.txt` | Full LLM reference with API docs and examples | Same as above, plus stack/feature changes |
| `public/robots.txt` | Bot crawl rules, Content Signals (`ai-train`, `search`, `ai-input`), and named AI crawler groups | New AI crawler becomes prominent, or site-wide AI consent changes |
| `public/sitemap.xml` | Static URL list for crawlers (includes `/llms*.txt` and `/.well-known/*` entries) | New high-value static or semi-static pages |
| `public/.well-known/api-catalog` | RFC 9727 API catalog (`application/linkset+json`) advertising upstream Aptos REST/GraphQL APIs | A new upstream API is consumed, a chain/network is added/retired, or OpenAPI/doc/status URLs change |
| `public/.well-known/agent-skills/index.json` | Agent Skills Discovery RFC v0.2.0 index with SHA-256 digests | Any `SKILL.md` under `public/.well-known/agent-skills/*/` is added, edited, or removed — run `node scripts/update-agent-skills-index.mjs` |
| `public/.well-known/agent-skills/*/SKILL.md` | Individual agent skills (URL routing, search, etc.) | Feature/routing changes that affect how agents should link into the explorer |
| `public/.well-known/mcp/server-card.json` | MCP Server Card (WebMCP transport + tools) | WebMCP tools added/removed or transport changes |
| `public/.well-known/agent-card.json` | A2A Agent Card | Navigation skills or explorer identity change |
| `public/.well-known/oauth-protected-resource` | RFC 9728 PRM (public site; empty `authorization_servers`) | Auth story changes |
| `public/auth.md` | Auth.md: no agent registration / no OAuth AS | Auth story changes |
| `vercel.json` | `Link` response headers (RFC 8288), `Vary: Accept`, well-known Content-Types | New discovery resources, new well-known paths, or changes to the discovery URL list |
| `app/ssr.tsx` + `app/utils/agentSearch.ts` + `app/utils/agentSearchMeta.ts` + `app/utils/markdownHomeNegotiation.ts` + `app/utils/agentDiscoveryHeaders.ts` | Outer SSR `fetch` serves Search for Agents (`/.well-known/search?q={query}`) and markdown for `Accept: text/markdown` (with `agent:` YAML front-matter) **before** TanStack Start's HTML-only Accept gate, and attaches discovery `Link` / `Vary: Accept` on HTML SSR (Vercel `headers` in `vercel.json` do not always apply to functions) | The Search for Agents or markdown-for-agents contract changes, or the canonical `llms*.txt` source moves |
| `app/utils/acceptMarkdown.ts` | Pure `Accept`-header parser (`prefersMarkdown`) used by SSR markdown negotiation | When negotiation rules change, update tests in `acceptMarkdown.test.ts` and `markdownHomeNegotiation.test.ts` |
| `app/components/WebMCPProvider.tsx` + `app/components/webMcpTools.ts` | WebMCP tools registered on `navigator.modelContext` | A major new top-level route becomes important for agent navigation, or tool schemas need to change |
| `scripts/update-agent-skills-index.mjs` | Regenerates `SHA-256` digests in the agent-skills index | Any change to a `SKILL.md` under `public/.well-known/agent-skills/*/` |
| `app/components/hooks/usePageMetadata.tsx` | JSON-LD structured data per page type | New page types or schema improvements |
| `app/routes/__root.tsx` | Root `<head>` AI meta tags, LLM doc link hints, and `<WebMCPProvider />` mount | Site-level description, topic changes, or agent-discovery providers |
| `docs/LLM_ACCESS.md` | Contributor quick reference (metadata SSOT, drift tests, agent-skills regen) | When LLM/SEO/agent-discovery workflow changes |
| `app/utils/llmsRouteCoverage.test.ts` | Ensures `llms.txt` / `llms-full.txt` keep core path snippets | When extending documented routes |
| `app/utils/agentSkillsIndex.test.ts` | Drift test: agent-skills schema, digests, frontmatter | When editing a `SKILL.md` or the index schema version |
| `app/utils/acceptMarkdown.test.ts` | Unit tests for `prefersMarkdown` | When the `Accept`-header parse rules change |
| `app/components/webMcpTools.test.ts` | Unit tests for the WebMCP tool factory | When a tool is added, removed, or its input schema changes |
| `docs/FEATURES_SPECIFICATION.md` | Canonical feature catalog with `FEAT-*` IDs and test coverage map (see `FEAT-SEO-004` for agent discovery) | Any feature added, changed, or removed |

### Route / Tab Checklist

When you **add a new route or tab**, update all of the following:

- [ ] `public/llms.txt` — add the path pattern under the correct section
- [ ] `public/llms-full.txt` — add the path pattern **and** a description of what the page shows; update the "Last updated" date at the top
- [ ] `public/sitemap.xml` — add an entry if the page is static or semi-static (e.g., a framework account page, a well-known coin)
- [ ] `app/components/hooks/usePageMetadata.tsx` — add a `case` in `generateStructuredData` if the page needs a new entity-specific JSON-LD schema

When you **remove or rename a route**, remove or update the corresponding entries in all four files.

### llms-full.txt Conventions

- The `> Last updated:` line at the top must be updated to today's date on every substantive edit.
- Tab paths must be listed as full path examples, not just tab names.
- Any new external API the explorer starts consuming (e.g., a new price feed) should be added to the "API Endpoints Used by the Explorer" section.
- The "Technical Stack" section should reflect the major version of React, TypeScript, MUI, and Vite currently in `package.json`.

### Structured Data Conventions

- Every new **page type** (e.g., a new entity like "collection" or "multisig") should get a `case` in `generateStructuredData()` in `usePageMetadata.tsx` with an appropriate schema.org type and an `identifier` field extracted from the canonical URL.
- The `WebSite` schema's `potentialAction: SearchAction` uses `/?search={search_term_string}` — update the `urlTemplate` if the search URL pattern changes.

### Agent Discovery Checklist

Machine-readable metadata for autonomous agents lives alongside the LLM docs. Keep it accurate — agents consume these surfaces directly:

- [ ] **New route, tab, or entity type**: consider whether the `aptos-explorer-urls` skill (`public/.well-known/agent-skills/aptos-explorer-urls/SKILL.md`) needs a new bullet under **Entity → URL template**. After editing any `SKILL.md`, run `node scripts/update-agent-skills-index.mjs` to refresh digests — the drift test `app/utils/agentSkillsIndex.test.ts` will fail otherwise.
- [ ] **New top-level navigation surface**: if an agent should be able to open it programmatically, add a tool to `app/components/webMcpTools.ts` (with a JSON Schema `inputSchema` and `readOnlyHint: true`) and cover it in `app/components/webMcpTools.test.ts`. Do **not** add tools that mutate state or sign transactions — WebMCP tools here are strictly navigation-only.
- [ ] **New upstream API** (new chain, new indexer, a price/analytics feed): add an `anchor` entry to `public/.well-known/api-catalog` with `service-desc` (OpenAPI URL), `service-doc`, and `status` links. Also add it to the "API Endpoints Used by the Explorer" section of `public/llms-full.txt`.
- [ ] **New discovery resource** (anything under `/.well-known/…`): add it to both `Link` response headers in `vercel.json` (the `/` and `/(.*)` entries) and to the Content-Types / Cache-Control block further down. Add a `<url>` entry to `public/sitemap.xml`.
- [ ] **Content Signals** (`public/robots.txt`): if the `ai-train`, `search`, or `ai-input` defaults change, update the top-level `Content-Signal` line **and** the per-AI-crawler copies (they must agree).
- [ ] **Markdown negotiation**: SSR (`app/ssr.tsx` / `app/utils/markdownHomeNegotiation.ts`) serves bundled `llms.txt` for `Accept: text/markdown` on `/` and `/index.html`. If the canonical markdown source moves, update the bundled import and `app/utils/acceptMarkdown.ts` if parsing rules change.
- [ ] **Docs + changelog**: add `FEAT-SEO-004` coverage notes to `docs/FEATURES_SPECIFICATION.md` (Appendix B) for new tests, and list user-facing discovery changes under `CHANGELOG.md` → `[Unreleased]`.

---

## Getting Help

- **Routing and URLs**: Read [Routing and navigation](#routing-and-navigation) above, then `app/router.tsx`, `app/routing.tsx`, and `app/routes/`
- **Data fetching**: See patterns in `app/api/hooks/`
- **Styling & Design System**: Review `docs/DESIGN_SYSTEM.md`, `app/themes/tokens.ts`, and `app/components/ui/` before adding new surfaces, badges, tables, or empty/error states
- **Deployment**: Check `vercel.json` and `RATE_LIMITING.md`
- **Caching & refresh times**: See `CACHING.md`
- **Context optimization**: See `CONTEXT_OPTIMIZATION.md`
- **LLM/AI discoverability**: See `docs/LLM_ACCESS.md`, `public/llms.txt`, `public/llms-full.txt`, and `public/robots.txt`
- **Agent discovery surfaces**: See `FEAT-SEO-004` in `docs/FEATURES_SPECIFICATION.md`, `public/.well-known/api-catalog`, `public/.well-known/agent-skills/index.json`, `public/.well-known/agent-card.json`, `public/auth.md`, SSR `Link` headers (`app/utils/agentDiscoveryHeaders.ts`), markdown negotiation (`app/ssr.tsx` / `app/utils/markdownHomeNegotiation.ts`), and the WebMCP tools in `app/components/WebMCPProvider.tsx` / `webMcpTools.ts`
- **Features & test coverage**: See `docs/FEATURES_SPECIFICATION.md` for the full feature catalog with `FEAT-*` IDs, existing test coverage (Appendix B), and coverage gaps (Appendix C)
- **Internationalization**: See [Internationalization](#internationalization) above, then `app/i18n/`, FEAT-I18N-001, and FEAT-SETTINGS-003. Keep the shipped-locales table in this file in lockstep with `SUPPORTED_LOCALES`.
- **Search URL for AI links**: `/?search={query}` — the home page search bar accepts this param and shows inline results
