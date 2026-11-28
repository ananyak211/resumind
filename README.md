# Resumind

A GenAI resume-tailoring assistant. You upload a resume once; for each job you're applying
to, it suggests wording changes that make your existing experience read as a stronger match
for that job — without inventing anything you didn't already do.

## What it does

1. Upload your resume (DOCX, or PDF which is converted to DOCX on the way in).
2. Paste a job description. The backend extracts what it actually asks for — skills, tools,
   responsibilities, seniority — grounded in the JD's own words, nothing inferred.
3. Each resume bullet is checked against those requirements for existing evidence.
4. For bullets that have evidence but could read more directly to the JD, Claude proposes a
   reworded version. Every proposal is fact-checked twice (a deterministic checker, then an
   LLM check) before the user ever sees it.
5. You review every suggestion — accept, edit, or reject it — and export a tailored copy.
   Nothing is written until you approve it, and the original file is never touched.
6. The tailored copy is saved as a version in your Resume Library, linked to the job you
   tailored it for. Once you mark a version as submitted to an application, it's locked.

## The core principle

**The model can only reword what's already there. It can never add to it.**

No suggestion may introduce a number, tool, technology, employer, title, date, team size, or
outcome that isn't already in the source bullet. This is enforced twice, independently:

- **Deterministic checker** (`backend/app/services/fact_check.py`): regexes and word lists
  catch new numbers, percentages, currency, tool names, and verbs that claim more seniority
  or ownership than the original ("helped with" becoming "led").
- **LLM fact-check** (`prompts/fact_check.md`): a second model call, given only the original
  bullet and nearby context, asked one question — does the rewrite claim anything the
  original doesn't support?

A suggestion that fails either check is discarded silently; the user only ever sees the
original bullet. This rule is re-verified independently in `evals/run_evals.py` by a *third*,
differently-worded judge that never sees the production fact-check's own verdict — see
[Evals](#tests-and-evals).

The same discipline extends to privacy: resume and JD text must never reach a log, an error
response, or an analytics event (see `docs/privacy-audit.md` and `backend/app/analytics.py`).

## Architecture

```mermaid
flowchart TB
    User(["User"])

    subgraph Frontend["Frontend — Next.js / TypeScript"]
        Upload["Upload screen"]
        JD["JD entry & evidence screen"]
        Review["Suggestions review"]
        Library["Resume Library"]
        Roles["Roles for you"]
    end

    subgraph Backend["Backend — FastAPI / Python"]
        API["REST API<br/>(auth, validation, error sanitising)"]
        Parser["Parser<br/>parsing.py / pdf_conversion.py"]
        JDA["JD analysis<br/>jd_analysis.py"]
        Evidence["Evidence mapping<br/>evidence.py"]
        Rewriter["Rewriter + fact-check<br/>rewriter.py / fact_check.py"]
        Writer["Writer<br/>writing.py (in-place DOCX edit)"]
        TitlesSvc["Role recommender<br/>roles.py"]
        Repo[("In-memory repository<br/>(Supabase migration not yet wired up)")]
        Blobs[("Local blob storage<br/>(Supabase Storage not yet wired up)")]
        Analytics["Analytics gateway<br/>analytics.py"]
    end

    Claude[["LLM via OpenRouter<br/>(openai SDK, default model: anthropic/claude-opus-5)"]]
    PostHog[["PostHog"]]

    User --> Upload & JD & Review & Library & Roles
    Upload & JD & Review & Library & Roles --> API

    API --> Parser --> Repo
    API --> JDA --> Claude
    API --> Evidence --> Claude
    API --> Rewriter --> Claude
    API --> Writer --> Blobs
    API --> TitlesSvc --> Claude
    API --> Repo
    API --> Analytics --> PostHog
```

Everything downstream of upload — parsing, evidence mapping, rewriting, export — only ever
handles one file format (DOCX). A PDF upload is converted once, at the door
(`app/services/pdf_conversion.py`), so none of that logic has a second code path to maintain.

### Request flow for one tailored bullet

```mermaid
sequenceDiagram
    participant U as User
    participant F as Frontend
    participant B as Backend
    participant C as Claude

    U->>F: Paste job description
    F->>B: POST /jobs
    B->>C: Extract requirements (grounded in JD text)
    C-->>B: Requirements
    F->>B: POST /resumes/{id}/jobs/{id}/evidence
    B->>C: Map each requirement to resume bullets
    C-->>B: Evidence links
    F->>B: POST /suggestions
    loop each evidence-backed bullet
        B->>C: Rewrite toward the requirement
        C-->>B: Candidate rewrite
        B->>B: Deterministic fact-check
        B->>C: LLM fact-check
        C-->>B: Pass / fail
    end
    B-->>F: Suggestions (only the ones that passed both checks)
    U->>F: Accept / edit / reject each one
    F->>B: POST /versions (approved changes only)
    B->>B: Apply changes in place, export DOCX
    B-->>F: Download link
```

## Setup

Requires Python 3.11 and Node 20+.

```bash
git clone <this repo> && cd resume-career-assistant
cp .env.example .env                  # the backend reads this from the repo root
cp .env.example frontend/.env.local   # only the NEXT_PUBLIC_* lines are read here

# Backend
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

# Frontend
cd ../frontend
npm install
```

Fill in the repo-root `.env`:

- `AUTH_MODE=dev` for local development (any `dev-<name>` bearer token is accepted; the
  frontend signs itself in as `dev-local` automatically when `NEXT_PUBLIC_AUTH_MODE=dev`).
  Use `supabase` with real Supabase project values for anything beyond local development.
- `OPENROUTER_API_KEY` — required for anything that calls the LLM (JD analysis, evidence
  mapping, rewriting, fact-check, role recommendations, real eval runs). `LLM_MODEL` is an
  OpenRouter model id (default `anthropic/claude-opus-5`) - see openrouter.ai/models for others.
- `POSTHOG_API_KEY` — optional; with none set, analytics events are dropped, not queued.

Run it:

```bash
# Backend, from backend/ with the venv active
uvicorn app.main:app --reload --port 8000

# Frontend, from frontend/, in another shell
npm run dev
```

Open `http://localhost:3000`.

## Tests and evals

```bash
# Backend (from backend/, venv active)
pytest

# Frontend (from frontend/)
npm run lint
npx tsc --noEmit
npm run test

# Evals (from the repo root; needs OPENROUTER_API_KEY — it calls the real LLM)
python evals/run_evals.py

# Evals, harness self-check only — no API key or network calls, replays scripted responses
python evals/run_evals.py --smoke
```

`evals/run_evals.py` runs the full tailoring pipeline over sample resume/JD pairs and checks
four things: fabrication (two independent checks, see [above](#the-core-principle)), format
fidelity (the writer's round-trip checklist, run against real generated suggestions), JD
requirement coverage, and per-stage latency. It writes a Markdown report to `evals/reports/`
(gitignored) and **exits non-zero if either fabrication check finds anything, in any pair** —
see [`docs/DEMO.md`](docs/DEMO.md) for the latest report.

## Known limitations

- **DOCX is the only format the pipeline actually edits.** A PDF upload is converted to DOCX
  on the way in (text only — layout, columns, and styling are not preserved). Everything
  after that point, including the final export, is DOCX round-tripped in place.
- **Supported resume layouts**: heading-styled sections (Word's Heading styles), bold or
  ALL-CAPS text used as headings, section headings at Heading 2 under a Heading 1 role,
  glyph or dash bullets, and tables. A resume with ambiguous headings or no headings at all
  is still accepted and still processed; the parser flags it (`needs_review`, section-level
  and a document-level flag in the API response) rather than silently guessing at structure
  it isn't confident about — but there is currently no screen that surfaces this flag to the
  user or lets them correct it (the one that did, a per-section review step between upload
  and the job description, was removed from the flow by request). The flag and the
  correction endpoint (`PATCH /resumes/{id}/profile`) still exist on the backend.
- **Storage is in-memory**, not a real database. Everything resets when the backend
  restarts. A Supabase migration was assigned early on but never executed — there is no
  `supabase/` directory yet.
- **No Application Tracker.** The PRD section defining the real tracker's status list has
  never been provided, so `application_created`/`status_changed` analytics events and the
  "locked" rule for submitted versions are implemented against a placeholder binary field
  (`none` / `submitted`) rather than a real status pipeline — see `VersionRecord.locked`'s
  docstring in `backend/app/storage/repository.py`.
- **Analytics and real evals need live credentials.** With no `OPENROUTER_API_KEY`, nothing
  that calls the LLM works beyond the `--smoke` eval harness check; with no `POSTHOG_API_KEY`,
  analytics events are silently dropped rather than queued.
- **Retention is a best-effort startup sweep**, not a scheduled job — see
  `backend/app/services/retention.py`.
