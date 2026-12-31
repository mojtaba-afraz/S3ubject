# S3ubject design system — "Clear Glass"

Source of truth for how S3ubject looks and behaves. Tokens live in
`src/index.css`; components are shadcn/ui (Radix) in `src/components/ui/`.
When a rule here and the code disagree, fix one of them in the same change.

## Brand

**Tagline:** A fast, open-source desktop client for S3-compatible storage.
Use it as written (GitHub description, README, About, store listings).

| Asset | Where |
|---|---|
| App icon (1024 source, with OS padding) | `design-system/s3ubject/assets/app-icon.svg` → `pnpm tauri icon <svg>` regenerates `src-tauri/icons/*` |
| Mark alone (tile, no padding) | `design-system/s3ubject/assets/app-icon-tile.svg` |
| Favicon | `public/s3ubject-icon.svg` (same drawing) |
| Logo lockup for light / dark backgrounds | `design-system/s3ubject/assets/logo-light.png`, `logo-dark.png` (2x) |
| GitHub social preview (1280 × 640) | `design-system/s3ubject/assets/social-preview.png` |
| Mark + wordmark in the UI | `src/components/brand/Logo.tsx` (`LogoMark`, `Wordmark`, `Logo`) |

The PNGs are rendered from HTML sources in `design-system/s3ubject/brand/`
with the app's own Inter font: edit the HTML, then run
`design-system/s3ubject/brand/render.sh` (needs Google Chrome).

- **Mark:** a bucket holding stored layers, white on a cobalt tile (`#3F8CFF → #0B4FC4`).
- **Wordmark:** "S3ubject" in Inter semibold, tight tracking; "S3" in the link color. Always Latin, left to right, even in Persian UI.
- **Lockup:** mark on the left, wordmark on the right, gap = ¼ of the mark's height; the wordmark's cap height is about ⅔ of the mark.
- **Clear space:** at least ½ of the mark's height on every side. **Minimum size:** mark 16 px; lockup 96 px wide.
- **Don't:** recolor the tile or the bucket, put the white bucket on a light background without its tile, stretch or rotate the mark, outline the wordmark, set the wordmark in another font, or write it as "S3Ubject", "s3ubject" or "S3 ubject".
- **Voice:** plain, short, task-first. Say "folder", not "prefix"; "keys", not "credentials". No marketing words ("luxury", "blazing", "sleek", "effortless") and no emoji in names or descriptions. Errors say what happened and what to do; raw SDK text sits behind "Details". Only describe what works today; anything else is labelled "Planned".

## Principles

1. **Glass only on chrome.** Sidebar, toolbar, menus, dialogs and toasts may be translucent. The file list, tables and forms sit on an opaque surface so text is always readable.
2. **Real material, not decoration.** On macOS the window is transparent over the native `sidebar` vibrancy (`tauri.conf.json → windowEffects`) and `html[data-glass="true"]` turns on the blur. Windows and Linux get solid surfaces and native window frames (`tauri.windows.conf.json`, `tauri.linux.conf.json`).
3. **No control pretends.** Anything without a working backend is hidden or disabled with a reason. Never show success that did not happen.
4. **Keyboard first.** Every action is reachable by keyboard; shortcuts use ⌘ on macOS and Ctrl elsewhere (`src/lib/platform.ts`).
5. **RTL-ready.** Logical properties only (`ms/me/ps/pe/start/end`, `text-start`); arrows and chevrons flip with `rtl:`; keys, paths and endpoints render `dir="ltr"`, user-supplied names `dir="auto"`.

## Color tokens

All pairs below were computed (oklch → sRGB, WCAG 2.x) at **≥ 4.5:1**, including secondary text on glass at 85% over a pure white and a pure black wallpaper.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | `oklch(0.995 0.002 265)` | `oklch(0.185 0.008 265)` | Content surface (file list, pages) |
| `--chrome` | `oklch(0.965 0.004 265)` (85% on glass) | `oklch(0.215 0.01 265)` (85% on glass) | Sidebar, title bars |
| `--card` | white | `oklch(0.225 0.01 265)` | Cards, settings groups |
| `--popover` | white 92% (85% glass) | `oklch(0.235 0.01 265 / 0.9)` | Menus, dialogs, toasts (always blurred) |
| `--foreground` | `oklch(0.21 0.012 265)` | `oklch(0.965 0.004 265)` | Primary text |
| `--muted-foreground` | `oklch(0.45 0.014 265)` | `oklch(0.74 0.012 265)` | Secondary text — still ≥ 4.5:1 |
| `--primary` (`--brand`) | `oklch(0.52 0.2 258)` | `oklch(0.545 0.2 258)` | Primary buttons, current bucket; white text on it ≥ 4.5:1 |
| `--link` | `oklch(0.5 0.19 258)` | `oklch(0.76 0.13 250)` | Links, folder icons, "S3" in the wordmark |
| `--destructive` | `oklch(0.54 0.2 26)` | `oklch(0.68 0.19 24)` | Delete, errors |
| `--success` / `--warning` | `0.52 0.13 155` / `0.55 0.12 70` | `0.76 0.15 155` / `0.82 0.14 80` | Status only, always with an icon or text |
| `--selection` | brand at 14% | brand at 30% | Selected rows and tiles |
| `--border` / `--input` | ink at 12% / 18% | white at 10% / 16% | Hairlines, field outlines |

**Accent** (Settings → Appearance) swaps `--brand`/`--brand-link` with `html[data-accent]`: cobalt (default), violet, emerald, rose. Each was checked with white text.

**Never** use raw hex in components. Exceptions: provider monogram colors (`PROVIDERS[].color`) and accent swatches, which are data.

## Type

| Role | Font | Size / weight |
|---|---|---|
| UI (Latin) | Inter Variable (self-hosted, `@fontsource-variable/inter`) | body 14px; list rows 13px; meta 12px; never below 11px |
| UI (Persian) | Vazirmatn Variable — first in the stack under `:lang(fa)` | same scale |
| Keys, paths, ETags, endpoints | JetBrains Mono Variable | 11–12px |
| Headings | Inter semibold, tight tracking | page 18–24px, section 14px, group labels 12px uppercase |

No runtime web fonts (the app must work offline). Numbers in tables use `tabular`.

## Layout and density

- 8px grid. Title bars 52px (`h-13`), list rows 32px, sidebar rows 28–32px, status bar 28px.
- Sidebar 240px. Details panel 320px, inline from 1100px wide, overlaid below that.
- Minimum window 900 × 600: the toolbar moves New folder / Refresh / view switch into "…" below `xl`/`lg`.
- macOS: keep content 84px clear of the window buttons (`mac:ltr:pl-[84px]` on the sidebar title bar, `mac:rtl:pl-[84px]` on the main title bar). Empty parts of title bars carry `data-tauri-drag-region` (Tauri only drags from the element that has it).
- Radius: `--radius` 8px; small controls 6px, cards and dialogs 12px.

## Components

| Need | Use | Notes |
|---|---|---|
| Actions | `Button` | One primary per area (Upload in the explorer, Save in forms). `outline` for secondary, `ghost` for toolbar icons, `destructive` for delete. Icon-only buttons need `aria-label` and a tooltip. |
| Confirm a destructive action | `AlertDialog` | Names the item and the consequence; the confirm button says the verb ("Delete file"). |
| Forms | `Label` + `Input` / `InputGroup` | Visible labels, help text under the field, errors in place (`aria-invalid` + `aria-describedby`). Test connections before saving. |
| Menus | `DropdownMenu` (row "…", overflow) + `ContextMenu` (right-click, menu key, Shift+F10) | Both built from the same entries (`explorer/ItemMenu.tsx`). |
| Command palette | `CommandDialog` (cmdk) | ⌘K / Ctrl+K. |
| Feedback | `sonner` via `src/lib/notify.ts` | Toasts confirm; errors that need action are shown inline (`ErrorBlock`) with Retry and Details. |
| Empty / error states | `EmptyState`, `ErrorBlock` (`components/common`) | Say what is missing and offer the next step. |
| Loading | `Skeleton` in the shape of the content; spinners only inside buttons and small status marks. |

## Motion

150–200 ms ease-out for state changes; dialogs fade/zoom 95→100 with no overshoot. No endless or decorative animation. `prefers-reduced-motion` turns all of it off (`src/index.css`).

## Accessibility checklist (per screen)

- Text and icons ≥ 4.5:1 (3:1 for large text and non-text UI).
- Status never by color alone (icon + text).
- Visible focus ring (`--ring`) on everything focusable; roving focus in the file list and grid.
- Dialogs trap focus, return it on close, and one Esc closes only the top layer; global shortcuts pause while a dialog or menu is open.
- Lists expose `role="grid"`, `aria-selected`, `aria-sort`; the sidebar uses `aria-expanded` / `aria-current`.
