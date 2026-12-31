# Deploying Resumind

Four pieces, deployed in this order (each depends on the one before it):

1. Supabase production project (database, auth, storage)
2. Document service (Railway or Fly.io)
3. Next.js app (Vercel)
4. Inngest production sync

## 1. Supabase production project

1. Create a new project at [supabase.com](https://supabase.com) (or use an existing one
   dedicated to production - never reuse a dev/staging project for real user data).
2. Apply every migration, in order:

   ```bash
   for f in supabase/migrations/*.sql; do
     psql "$SUPABASE_DB_URL" -f "$f"
   done
   ```

   `$SUPABASE_DB_URL` is Settings → Database → Connection string (session pooler, port 5432)
   in the Supabase dashboard, with the password filled in. Each migration also creates its
   table's row-level security policy - `0023_grants.sql` additionally grants `anon`/
   `authenticated`/`service_role` table access, which Supabase normally auto-provisions when
   you create tables through its own tooling; applying migrations via raw `psql` skips that
   auto-provisioning, so this grants migration is **not optional**. `0018_storage_buckets.sql`
   creates the three private storage buckets (`originals`, `versions`, `exports`).
3. Settings → API: copy the Project URL, the `anon`/publishable key, and the
   `service_role`/secret key. These become `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
4. Authentication → Providers: enable **Email** (magic link). Authentication → URL
   Configuration:
   - **Site URL**: your production domain (e.g. `https://resumind.app`) - this is what
     `supabase.auth.signInWithOtp()`'s magic-link email redirects to by default.
   - **Redirect URLs**: add `https://resumind.app/auth/callback` (and your Vercel preview
     domain pattern, e.g. `https://resumind-*.vercel.app/auth/callback`, if you want magic
     links to work on preview deployments too).
5. Never commit or log the database password or the `service_role` key. Rotate the
   `service_role` key in the dashboard if it's ever pasted somewhere outside an env var store.

## 2. Document service (Railway or Fly.io)

`services/doc` already has a working `Dockerfile` (Python 3.12 + LibreOffice headless). It
takes no environment variables of its own - it's a stateless parsing/conversion service the
Next.js app's Inngest functions call into.

### Option A: Railway

```bash
cd services/doc
railway init                 # or: railway link, if the project already exists
railway up                   # builds the Dockerfile and deploys
railway domain               # generates a public *.up.railway.app URL - copy it
```

Railway builds straight from the `Dockerfile` with no extra config. Confirm it's up:

```bash
curl https://<your-service>.up.railway.app/health   # -> {"status": "ok"}
```

### Option B: Fly.io

```bash
cd services/doc
fly launch --no-deploy        # generates fly.toml; choose a region, decline a Postgres add-on
fly deploy
fly status                    # -> the https://<app>.fly.dev URL
```

Either way, the result is one URL - this becomes `DOC_SERVICE_URL` in the Next.js app's
environment (step 3). Health-check it before moving on:

```bash
curl https://<your-doc-service-url>/health
```

## 3. Next.js app (Vercel)

```bash
npx vercel login              # interactive - opens a browser/email link
npx vercel link                # from the repo root
```

Set every environment variable below (Vercel dashboard → Settings → Environment Variables,
or `vercel env add <NAME>` per variable) for the **Production** environment:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | from step 1.3 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | from step 1.3 |
| `SUPABASE_SERVICE_ROLE_KEY` | from step 1.3 - **server-only**, never prefix with `NEXT_PUBLIC_` |
| `LLM_API_KEY` | your LLM provider key (OpenRouter) |
| `LLM_MODEL_REWRITE` | e.g. `openai/gpt-4o-mini` |
| `LLM_MODEL_JUDGE` | e.g. `openai/gpt-4o-mini` |
| `EMBEDDING_MODEL` | e.g. `openai/text-embedding-3-small` |
| `DOC_SERVICE_URL` | the Railway/Fly URL from step 2 |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | from the Inngest dashboard (step 4) - add these *after* creating the production Inngest app, or leave unset and redeploy once you have them |
| `JOBS_API_KEY` | your JSearch/RapidAPI key |
| `RESEND_API_KEY`, `RESEND_FROM_ADDRESS` | Resend production key; the from-address's domain must be verified in Resend |
| `SENTRY_DSN` | optional - omit to disable error reporting |
| `POSTHOG_KEY` | optional - omit to disable analytics |

Deploy:

```bash
npx vercel --prod
```

Then, in Supabase's Auth → URL Configuration (step 1.4), add the resulting
`https://<project>.vercel.app` domain (and any custom domain you attach) to both Site URL and
Redirect URLs if you haven't already.

## 4. Inngest production sync

1. Create a production app in the [Inngest dashboard](https://app.inngest.com) (or use an
   existing one). Copy its **Event Key** and **Signing Key**.
2. Add `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` to the Vercel project's environment
   variables (if you didn't already in step 3) and redeploy: `npx vercel --prod`.
3. In the Inngest dashboard, under the app's settings, **sync** it by pointing at your
   deployed app's Inngest endpoint: `https://<your-domain>/api/inngest`. Inngest discovers
   every registered function (`parse-resume`, `analyze-job`, `run-tailor-session`,
   `run-analysis`, `refresh-recommendations`, `send-reminder-emails`) from that one route.
4. Confirm `refresh-recommendations` (Module 8's daily cron) shows up with its schedule in the
   dashboard - that's the only one that fires on a timer rather than an app event.

## Post-deploy checklist

- [ ] `curl https://<your-domain>/api/inngest` returns Inngest's introspection JSON (confirms
      the route is live and the signing key is valid).
- [ ] Sign up with a real email and confirm the magic link arrives and logs you in.
- [ ] Upload a resume and confirm it reaches "parsed" (exercises the Next.js app → Inngest →
      document service round trip end to end).
- [ ] Tailor one JD and confirm suggestions appear (exercises the LLM adapter and validator).
- [ ] Check Supabase's `usage_events` table has rows after that tailoring session.
- [ ] If Sentry is configured, trigger a test error and confirm it appears in the Sentry
      project.

## Rotating a credential

Any of these can be rotated independently without redeploying the others, by updating the
single affected env var and redeploying only the Next.js app (`npx vercel --prod`):
`SUPABASE_SERVICE_ROLE_KEY` (Supabase dashboard → Settings → API → regenerate, then update
Vercel), `LLM_API_KEY`, `JOBS_API_KEY`, `RESEND_API_KEY`. Rotating `INNGEST_SIGNING_KEY`
additionally requires re-syncing the app in the Inngest dashboard (step 4.3).
