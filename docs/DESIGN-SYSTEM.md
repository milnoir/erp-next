# Design system

The visual language of CRM Next (Triplan CRM v2), made product-neutral. It is built for dense,
everyday back-office work: restrained, compact, readable, and calm under load.

## Principles

1. **One system.** Every record page uses the same shell, collection, tab strip, record sections,
   controls, feedback and motion. Pages change their content and data, not their presentation.
   Improve a shared component where it lives instead of styling a one-page variant.
2. **Labels over explanations.** Use clear labels, grouping and hierarchy. Remove helper text that
   repeats a title or an obvious action; keep text that changes a decision (scope, consequences,
   format requirements, recovery from an error).
3. **One primary action per region.** Secondary actions go in the "more actions" menu.
4. **Density from removal.** Gain space by removing repetition and wrappers before shrinking type
   or controls. Table values stay readable; touch targets stay 44 px on touch devices.
5. **Honest states.** Loading shapes match the component; empty, no-match, error with retry,
   read-only, conflict and "not connected" states are designed. Success appears only after the
   server confirmed it.
6. **Motion with a purpose.** 150–220 ms, ease-out, from the trigger. Keyboard and reduced-motion
   paths are immediate. No decorative bounce, no animation replayed on refresh.

## Tokens

All colours, sizes and timings are CSS custom properties in
[`src/styles/tokens.css`](../src/styles/tokens.css). Components never hard-code a colour, so a
rebrand or a dark theme is a token change.

| Group | Tokens | Notes |
|---|---|---|
| Brand | `--accent`, `--accent-hover`, `--accent-soft`, `--accent-ink`, `--accent-strong`, `--on-accent`, `--nav`, `--brand-gradient` | `--accent-ink` is the text/icon accent (AA on `--accent-soft`); `--accent` fills the primary button. |
| Surfaces | `--canvas`, `--surface`, `--surface-muted`, `--field`, `--hover`, `--border`, `--line`, `--control-border` | The canvas is the background; panes and header items are `--surface` blocks on it. |
| Table | `--table-head`, `--row-hover`, `--row-open`, `--row-current`, `--skeleton` | Open and focused rows are distinguished from bulk selection. |
| Text | `--text`, `--muted`, `--nav-text`, `--nav-icon`, `--focus`, `--selection` | |
| Status | `--success`, `--warning`, `--danger`, `--info` and their `-surface` / `-border` pairs | Never rely on colour alone: badges carry a label. |
| Elevation | `--shadow-menu`, `--shadow-lg`, `--shadow-dialog`, `--backdrop` | Only floating surfaces have shadows. |
| Geometry | `--radius` (16), `--control-radius` (8), `--sidebar-width` (244), `--rail-width` (48), `--list-width` (326), `--shell-gap`, `--workspace-gap` (12), `--workspace-control-height` (32 → 44 on touch/phone), `--header-control-height` (36 → 44) | One control height aligns filters, tabs and workspace tools. |
| Type | `--font` (Inter), `--type-meta` 11, `--type-ui` 12, `--type-field` 13, `--type-body` 14 | Phone inputs are 16 px to avoid zoom-on-focus. |
| Motion | `--ease` `cubic-bezier(.23,1,.32,1)`, `--motion-fast` 160 ms, `--motion-panel` 200 ms, `--motion-enter` 180 ms | |

Dark mode is `html[data-theme="dark"]` with the same token names. The theme is chosen in the
account menu, stored per browser and applied before the first paint.

## Layout

```text
┌──────────┬───────────────────────────────────────────────────────────────┐
│ Sidebar  │ Header: page title · global search            create · avatar │
│ (244 px, ├──────────────────────────┬─┬──────────────────────────────────┤
│ 48 px    │ Toolbar: search, filters,│ │ Tabs · position · ‹ › · close all│
│ rail)    │ list/table, full width   │↔│──────────────────────────────────│
│          │ ┌──────────────────────┐ │⇄│ Identity card                    │
│          │ │ Cards or table       │ │ │ Section · Section                │
│          │ └──────────────────────┘ │ │ Section (wide)                   │
│          │ range · ‹ › · rows · zoom│ │ Save bar (sticky)                │
└──────────┴──────────────────────────┴─┴──────────────────────────────────┘
```

- Each pane has a single scroll owner: the sidebar navigation, the list/table body and the record.
- The divider resizes the list (pointer or arrow keys; `Shift` for bigger steps) and swaps pane
  order. Widths, order and full-width mode are remembered per page.
- Layout reacts to **container** width, not only the viewport: the toolbar wraps below 560 px of
  list width, record sections become one column below 760 px of record width.
- Breakpoints: ≤ 1250 px narrower sidebar; ≤ 1000 px sidebar becomes a drawer and one pane is shown
  at a time (with a back button); ≤ 767 px phone sizes, 44 px controls and the bottom dock.
- Phone dock: it floats over the page as a glass capsule (`--surface` at 72 %, 20 px blur with
  160 % saturation, light inner edge, 29 px radius), opaque again without `backdrop-filter` or
  with reduced transparency. The page runs under it: `.app` sets `--dock-space` (80 px plus the
  bottom safe area) and scrollers end with that padding. A list scrolls as one page with its
  controls pinned and the pager at the end (changing page or page size returns to the top); a
  record's save bar sticks above the dock. Same dock as Triplan's CRM Next (Triplan #1053).

## Components

| Component | Markup / API | Rules |
|---|---|---|
| Button | `.button`, `.primary`, `.soft`, `.quiet`, `.danger`, `.compact`; `aria-busy="true"` while pending | One primary per region. Icon + short verb. |
| Icon button | `.icon-button` with `aria-label` | Every icon-only control has an accessible name and a title. |
| Badge | `Crm.collection.badge(value, statuses)` → `.badge.success/.warning/.danger/.info/.neutral` | Status = label + colour. Add `.plain` to drop the dot. |
| Segmented control | `Crm.segments.html(label, [[value, text, icon]], value, {name})`; listens with `crm:segment` | Arrow keys move; sliding indicator. |
| Switch | `<input type="checkbox" class="crm-toggle" role="switch">` inside `.switch-field` | Visible on/off text, 150 ms thumb. |
| Checkbox | any native checkbox | One treatment for tables, forms and settings; supports indeterminate. |
| Field | `.field` > label + `input/select/textarea`; `.field-error`, `.field-hint` | Native controls only; labels always visible; errors next to the field. |
| Accordion | `<details class="accordion">` | Used by record sections; open state remembered per page. |
| Action menu | `Crm.menu.open(trigger, items, onSelect)` | Anchored, viewport-bounded, arrow/Home/End/Escape, focus returns to trigger. Opening never navigates. |
| Dialog | `Crm.feedback.openDialog(...)`, `Crm.feedback.confirm(...)` | Native `<dialog>`; reserve for decisions and short forms. |
| Toast | `Crm.feedback.toast(message, {tone})` | Confirmed outcomes and failures only. |
| Copy | `Crm.feedback.copy(button, text)` | The check appears only after the clipboard write succeeded. |
| Skeleton | `Crm.feedback.skeleton.rows()`, `.record()`; tables mask rows, keep headers | Never a generic spinner, never an artificial delay. |
| Empty state | `Crm.feedback.emptyState({glyph, title, text, action, tone})` | Offer the recovery action (clear filters, retry). |

## Motion

- Implemented in [`src/styles/motion.css`](../src/styles/motion.css) and
  [`src/core/motion.js`](../src/core/motion.js).
- Only applies when `html[data-input="pointer"]` and the user does not prefer reduced motion. The
  last input type is tracked automatically; keyboard actions settle instantly.
- Floating surfaces (menus, panels, dialogs) fade and scale from their trigger in 160 ms.
- A genuinely new tab enters in 180 ms; ordinary refreshes keep keyed nodes and do not replay it.
- Pane swap and tab reorder use position-only FLIP (`Crm.motion.layout`). Continuous resizing is
  direct, never animated.
- `Crm.motion.animate()` cancels the previous animation of the same node: interruptions resume from
  the current pose.

## Accessibility checklist

- Visible focus on every control (`:focus-visible`, 3 px outline).
- Skip link to the list; landmarks: sidebar navigation, header, main, record section.
- Keyboard: `Ctrl/⌘ K` search, arrows in menus/segments/tabs/search results, `Alt+Arrow` reorders
  tabs, `Delete` closes a focused tab, `Ctrl/⌘ S` saves a record, `Escape` closes surfaces.
- Phone drawer makes the rest of the page `inert`; focus moves in and back out.
- 44 px targets on touch, 16 px inputs on phones, no disabled zoom.
- Test light and dark, 375 / 768 / 1024 / 1440 px, a narrow split pane and reduced motion.

## Icons and fonts

- Icons: Font Awesome 6 Free (solid and regular are loaded; brands are bundled but not linked).
  Use `Crm.dom.icon('name')` or `<i class="fa-solid fa-name" aria-hidden="true">`. No emoji.
- Font: Inter 400/500/600, self-hosted. Weights above 600 map to the 600 face.
