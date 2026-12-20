# Aptos Explorer Design System

Canonical UI tokens and reusable primitives for the Aptos Explorer. Built on top of MUI v9, WCAG-tested brand tokens (`app/themes/colors/aptosBrandColors.ts`), and IBM Plex typography (`app/themes/typography.ts`).

## Visual Language — Architectural & Crisp

- **Flat layered surfaces**: Static cards and content containers use `1px solid theme.palette.divider` translucent hairline borders with `boxShadow: "none"`. Only floating overlays (dialogs, popovers, drawers) carry elevation shadows alongside a crisp `1px` border.
- **Aptos palette**:
  - **Dark canvas**: `#0F0E0B` (`brandColors.black`), **paper surface**: `#171612` (`brandColors.ink`), **elevated surface**: `#21201C` (`brandColors.coal`), **hairline border**: `rgba(249, 249, 240, 0.14)` (`0.26` strong), **primary accent**: `#BADBEE` (`brandColors.babyBlue`).
  - **Light canvas**: `#F9F9F0` (`lightSurfaces.canvas`), **paper surface**: `#FFFFFF` (`lightSurfaces.raised`), **subtle inset**: `#F2EFE0` (`lightSurfaces.field`), **hairline border**: `rgba(15, 14, 11, 0.14)` (`0.26` strong), **primary accent**: `#1F5478` (`a11y.light.interactiveBlue`), **primary CTA fill**: `#0F0E0B` (`brandColors.black`).
  - Contrast pairs are verified by `app/themes/colors/aptosBrandColors.a11y.test.ts`.
- **Typography**:
  - Display headings (`h1`–`h3`): light `300`-weight `IBM Plex Serif` (`fontFamilySerif`) with tight tracking (`-0.02em` to `-0.03em`)
  - UI copy & controls: `IBM Plex Sans` (`fontFamilySans`)
  - On-chain identifiers, hashes, code, uppercase kickers, table headers, and tabular numbers: `IBM Plex Mono` (`fontFamilyMono` + `tabularNums` / `monoKicker`)

## Design Tokens (`app/themes/tokens.ts`)

| Token | Values | Use for |
| --- | --- | --- |
| `radii.xs` | `2px` | Inline code, micro indicators, segmented pills |
| `radii.sm` | `4px` | Buttons, inputs, filter chips, framed header controls, menu items |
| `radii.md` | `6px` | Surfaces, cards, tables, dialogs, popovers (`theme.shape.borderRadius`) |
| `radii.pill` | `9999px` | Status badges, hash pills, network pill |
| `surfacePadding` | `none (0)`, `sm (1.5)`, `md (2.5)`, `lg (3.5)` | Standardized container padding |
| `tabularNums` | `IBM Plex Mono` + `tabular-nums` | Ledger versions, block heights, balances, gas, TPS |
| `monoKicker` | `IBM Plex Mono` `11px` uppercase (`0.08em` tracking) | Stat labels, table column headers, section eyebrows |
| `getHeroGridSx` | `64px` hairline grid + radial fade mask | Subtle architectural hero backdrop |
| `getHeaderControlSx` | `4px` bordered subtle toolbar frame | Uniform header utility controls (theme, guide, settings, language) |
| `getSurfaceSx` | `"default" \| "subtle" \| "interactive"` | Flat 1px hairline surfaces |
| `getBadgeToneColors` | `"success" \| "error" \| "warning" \| "info" \| "neutral"` | Semantic status pills |

## Shared UI Primitives (`app/components/ui/`)

Import from `app/components/ui` instead of inventing ad-hoc `<Paper>` / `<Box>` cards or custom status pills:

- **`Surface`**: Base architectural container (`variant`, `padding`). `Card`, `CardOutline`, and `ContentBox` delegate to `Surface`.
- **`StatTile`**: KPI metric tile with mono tabular numerals, skeleton loading, optional accessible tooltip, and optional router link (`to`).
- **`SectionHeader`**: Page/section title row with heading level (`h1`–`h3`), optional `subtitle`, `badge`, and right-aligned `actions`.
- **`StatusBadge`**: Semantic pill badge (`tone`, `size`, optional `icon`) sized to `fit-content` so localized labels never clip.
- **`DataTableShell`**: Outlined flat table wrapper with subtle header band, uppercase column headers, crisp `1px` row dividers, horizontal scroll wrapper, and optional `toolbar`/`footer`.
- **`EmptyState`**: Centered architectural empty state (`title`, `description`, `icon`, `action`).
- **`ErrorState`**: Unified error alert card (`title`, `description`, `onRetry`, optional `extra` recovery slot).

## Accessibility & Internationalization Rules

- **Keyboard focus**: Never strip `:focus-visible` outlines. All tooltip info triggers must wrap icons in a focusable `<IconButton>` with an `aria-label`.
- **Interactive semantics**: Never nest `<button>` inside `<a>` or use `<Box onClick>` for interactive controls.
- **RTL**: Use logical properties (`marginInlineEnd`, `borderInlineStart`, `insetInlineEnd`) and check `LOCALE_META[locale].dir === "rtl"` when anchoring popovers or flipping directional icons.
- **i18n**: Use `useTranslation()` and avoid fixed-pixel widths on pills or buttons that hold translated copy.
