Project: GenAI Resume & Career Assistant

Source of truth for requirements: docs/PRD.md. Read it before starting any task.
If a task conflicts with the PRD, stop and ask.

## What this product does
Tailors a user's existing resume to a job description by rewording existing
experience only. Keeps the original format and facts. Tracks which resume
version went to which application.

## Non-negotiable rules
1. Never add information that is not in the source resume: no new numbers,
   tools, titles, employers, dates, team sizes, credentials or outcomes.
2. Every AI suggestion must reference its source bullet id and pass the
   fact-check step before the user sees it. If it fails, keep the original.
3. The master resume file is never modified. Tailored versions are stored as
   original file + change set (bullet id -> new text).
4. Exports edit text inside existing paragraphs and runs. Never regenerate
   the document from scratch. Unchanged text must be identical.
5. A version linked to a submitted application is locked: edits create a new version.
6. Resume text must never appear in logs, analytics events or error reports.
7. The user approves every change before export.

## Stack
- Frontend: Next.js (TypeScript) in /frontend
- Backend: Python 3.11 + FastAPI in /backend
- Database, auth, file storage: Supabase (migrations in /supabase/migrations)
- DOCX: python-docx. LLM calls go through backend/app/llm/client.py only.
- Prompts live as files in /prompts and are versioned, never inline strings.

## How to work
- Do one task at a time. Write a short plan first for anything touching more than 3 files.
- Write tests with the code. Run them. Do not say done until they pass.
- Keep functions small and typed. No secrets in code: use environment variables.
- Before finishing a task, list what you changed and anything you were unsure about.
- Do not add features that are not in the current task.

## Commands
- Backend tests: cd backend && pytest
- Frontend dev: cd frontend && npm run dev
- Evals: python evals/run_evals.py
