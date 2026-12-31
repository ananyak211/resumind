# Resumind design system

Captured 31 Dec 2026 for the SaaS UI revamp, then updated the same day for the landing motion and type pass. Product rules in `docs/PRD.md` still govern behaviour. This file records the visual system only.

## Sources

| Source | URL | What was inspected |
|---|---|---|
| UI Skills | https://www.ui-skills.com/ | Catalog plus landing-page-design, frontend-design, better-motion, accessible-animation, better-typography |
| Resend (YC W23) | https://resend.com | Dark canvas, large headline, product proof, giant footer wordmark |
| Linear | https://linear.app | Product UI as the hero, short copy, quiet multi-column footer |
| Clerk | https://clerk.com | Bold grotesque headline at weight 700 |
| Cal.com | https://cal.com | Thick display type, large closing wordmark |
| Framer | https://www.framer.com | Workspace demo as proof, three-step method |
| Mintlify (YC W22) | https://www.mintlify.com | Product UI in the first screen |
| Supabase (YC S20) | https://supabase.com | Dark canvas, product cards |
| Twenty (YC S23) | https://twenty.com | Quiet light app chrome |

Firecrawl branding extraction was unavailable (credits exhausted). Values below are a mix of inspected screenshots, live page structure, and implementation choices for this Next.js + Tailwind app.

## Observed patterns used

- Show the real product in the hero, not an abstract illustration.
- One primary CTA, repeated; secondary action stays quieter.
- Marketing and app share type, radius, and status colours.
- App chrome stays quiet so resume text and diffs remain the focus.
- Trust is process copy: cited facts, untouched format, user approval. No invented logos, metrics, or testimonials.
- Motion is one hero and product entrance, plus interaction motion. Reduced motion keeps short fades.
- Footer is a designed close with a large wordmark, not a one-line legal strip.

## Tokens

### Type

- UI and resume body: Geist (`--font-sans`)
- Headlines on every page: Bricolage Grotesque 700 / 800 (`--font-display`)
- Body 15px, small 13px
- Marketing hero: 40px mobile, 72px desktop, weight 800
- App headings: 18 / 24 / 32px, weight 700

### Marketing

| Role | Value | Notes |
|---|---|---|
| Background | `#09090B` | Near-black, from YC dark marketing sites |
| Foreground | `#FAFAFA` | Off-white |
| Muted | `#A1A1AA` | Secondary copy |
| Card | `#18181B` | Product mock frame |
| Border | `rgba(255,255,255,0.10)` | Hairline |
| CTA | `#FAFAFA` fill, `#09090B` label | One accent action |

### App

| Role | Value | Notes |
|---|---|---|
| Background | `#F6F4F0` | Warm off-white, estimated from quiet document UIs |
| Foreground | `#1C1917` | Stone-900 |
| Card | `#FFFFFF` | |
| Border | `#E7E5E4` | Stone-200 |
| Primary | `#18181B` | Near-black buttons and focus |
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

- Marketing: sticky translucent header, thick grotesque hero, product workspace mock in the first screen, problem / how it works / features / trust / pricing / FAQ / final CTA, designed footer.
- Auth and onboarding: same dark canvas; forms sit on a raised card. Auth, demo, and legal pages share the marketing footer.
- App: collapsible sidebar, top bar with one page title, mobile bottom tabs. Resume preview stays on a light paper surface.

## Motion

- Library: Framer Motion, with `MotionConfig reducedMotion="user"`.
- Hero copy and product preview enter once on load.
- Header menu, FAQ, and CTA press use short interaction motion.
- `prefers-reduced-motion: reduce` replaces movement with opacity. No parallax, Lenis, or marquees.

## Approximations

- Exact source-site font files, tracking, and animation were not copied.
- Logo marks from reference sites were not reused.
- Dark marketing is an adaptation of current YC sites; the signed-in app stays light so resume reading remains comfortable.
- Bricolage Grotesque is an implementation choice for thick display type; it is not copied from a single reference site.
