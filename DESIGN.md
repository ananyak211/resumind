# Resumind design system

Captured 31 Dec 2026 for the SaaS UI revamp, then updated the same day for type, motion, and a white-canvas colour pass. Product rules in `docs/PRD.md` still govern behaviour. This file records the visual system only.

## Sources

| Source | URL | What was inspected |
|---|---|---|
| Siteinspire | https://www.siteinspire.com/ | Homepage and Colourful category, 31 Dec 2026 |
| Siteinspire Colourful | https://www.siteinspire.com/websites/category/colourful | Piopiko, Beci Orpin, Funner, Drink Mockly, Amy Charlton cards |
| Funner | https://funner.com/ | Live homepage: white page, bright blue-to-teal hero, blue accents |
| UI Skills | https://www.ui-skills.com/ | Catalog plus landing, type, and motion skills |

Firecrawl branding extraction was unavailable (credits exhausted). Hex values below are implementation choices fitted to the inspected screenshots, not measured CSS from those sites.

## Observed patterns used

- A bright white marketing canvas, with colour living in CTAs and cards.
- One electric-blue primary action on white; secondary actions stay quieter.
- Editorial rows, a navy how-it-works panel, and a bento feature grid instead of equal pastel info boxes.
- Navy ink on white and pale colour for WCAG AA contrast.
- Supporting lines use Instrument Serif italic; headlines stay upright Bricolage Grotesque.
- Resume preview stays on a white paper surface so diffs remain readable.
- Status colours for Met / Partial / Missing stay semantically the same.

## Tokens

### Type

- UI and resume body: Geist (`--font-sans`)
- Marketing supporting lines: Instrument Serif italic (`--font-serif`)
- Headlines on every page: Bricolage Grotesque 700 / 800 (`--font-display`)
- Body 15px, small 13px
- Marketing hero: 40px mobile, 72px desktop, weight 800
- App headings: 18 / 24 / 32px, weight 700

### Marketing

| Role | Value | Notes |
|---|---|---|
| Background | `#FFFFFF` | Bright white field |
| Foreground | `#0B1F3A` | Navy ink |
| Muted | `#4B5D73` | Secondary copy |
| Card | `#FFFFFF` | Product mock and FAQ |
| Border | `#D5E4F2` | Cool hairline |
| CTA | `#155EEF` fill, `#FFFFFF` label | Electric blue primary action |
| Colour blocks | `#D6F3FF` `#FFE0F0` `#E4FFD6` `#FFE8CC` | Cyan, pink, lime, orange |
| Footer band | `#DCEEFF` | Ice-blue close |

### App

| Role | Value | Notes |
|---|---|---|
| Background | `#F7FBFF` | Cool white |
| Foreground | `#0B1F3A` | Navy ink |
| Card | `#FFFFFF` | |
| Border | `#D5E4F2` | |
| Primary | `#155EEF` | Electric blue buttons and focus |
| Success / Met | `#0F766E` text | Teal hue kept; darkened for AA |
| Warning / Partial | `#B45309` text | Amber hue kept; darkened for AA |
| Danger / Missing | `#BE123C` text | Rose hue kept; darkened for AA |
| Diff insert | `#DCFCE7` | Unchanged |
| Diff remove | `#FEE2E2` | Unchanged |

### Radius

- App cards: 10px
- Inputs: 8px
- Buttons and chips: full pill

## Layout

- Marketing: sticky translucent header, thick grotesque hero, product workspace mock in the first screen, editorial problem rows, a moving how-it-works panel, a bento feature grid, full-width trust statements, pricing / FAQ / final CTA, ice-blue footer with a blue wordmark.
- Auth: split screen with a navy proof rail on desktop and the email-and-password form on the right. Login and signup share the marketing header and footer, and link to each other.
- Onboarding, demo, privacy, and terms use the same marketing header and footer as the landing page.
- App: collapsible sidebar, top bar with one page title, mobile bottom tabs. White cards on the cool canvas, display headings, and a navy lead panel on the dashboard. Resume preview stays on a light paper surface.

## Motion

- Library: Framer Motion, with `MotionConfig reducedMotion="user"`.
- Hero copy and product preview enter once on load.
- The product preview loops through upload, match, review, and download, with a resume card moving across the workspace.
- How it works advances a large step panel while a resume card travels along the track.
- Header menu, FAQ, and CTA press use short interaction motion.
- `prefers-reduced-motion: reduce` replaces movement with opacity and holds the finished tailored state. No parallax, Lenis, or marquees.

## Approximations

- Exact source-site font files, tracking, hex values, and animation were not copied.
- Logo marks and illustrations from reference sites were not reused.
- The white / electric-blue / cyan-pink-lime-orange palette is an adaptation of Siteinspire colourful sites with a white page, tuned so resume reading and status colours stay clear.
