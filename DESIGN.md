# Resumind design system

Captured 31 Dec 2026 for the SaaS UI revamp. Product rules in `docs/PRD.md` still govern behaviour. This file records the visual system only.

## Sources

| Source | URL | What was inspected |
|---|---|---|
| Resend (YC W23) | https://resend.com | Live homepage screenshot: near-black canvas, serif headline, one primary CTA, product proof below the fold |
| Supabase (YC S20) | https://supabase.com | Live homepage screenshot: dark canvas, product cards on the first screen, compact header |
| Mintlify (YC W22) | https://www.mintlify.com | Live homepage screenshot: real product UI in the hero, logo proof, large type |
| Twenty (YC S23) | https://twenty.com | Live homepage: quiet light chrome, large headline, product UI as the proof |
| Dribbble SaaS landing | https://dribbble.com/shots/27241983-AI-SaaS-Analytics-Dashboard-Landing-Page-Data-Analytics-Web-UI | Shot image: framed product dashboard under the hero, pill CTAs |
| Dribbble YC SaaS landing | https://dribbble.com/shots/27297245-SaaS-Web-Design-AI-Team-Automation-Full-Landing-Page | Shot image: product panels, how-it-works, trust metrics |

Firecrawl branding extraction was unavailable (credits exhausted). Values below are a mix of inspected screenshots, live page structure, and implementation choices for this Next.js + Tailwind app. Spacing marked as estimated is not measured CSS from the source sites.

## Observed patterns used

- Show the real product in the hero, not an abstract illustration.
- One primary CTA, repeated; secondary action stays quieter.
- Marketing and app share type, radius, and status colours.
- App chrome stays quiet so resume text and diffs remain the focus.
- Resume-builder chat UIs on Dribbble were reviewed and not copied: Resumind is a review-and-accept loop.

## Tokens

### Type

- UI: Geist (`--font-sans`)
- Marketing headlines: Instrument Serif (`--font-display`)
- Body 15px, small 13px
- Marketing hero: 40px mobile, 72px desktop (implementation choice)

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

- Marketing: sticky translucent header, large serif hero, product workspace mock, problem / how it works / features / trust / pricing / FAQ / final CTA.
- Auth and onboarding: same dark canvas; forms sit on a raised card.
- App: collapsible sidebar, top bar with one page title, mobile bottom tabs. Resume preview stays on a light paper surface.

## Approximations

- Exact source-site font files, tracking, and animation were not copied.
- Logo marks from reference sites were not reused.
- Dark marketing is an adaptation of current YC sites; the signed-in app stays light so resume reading remains comfortable.
