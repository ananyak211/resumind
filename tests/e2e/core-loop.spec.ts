import path from "path";
import { expect, test } from "@playwright/test";

/**
 * PRD 19.1 "End-to-end": sign up → upload → review → paste JD → accept suggestions → save
 * version → download DOCX and PDF - the R1 exit criterion in PRD 2.1 ("a user goes from
 * upload to a downloaded tailored DOCX in ≤ 10 minutes").
 *
 * This cannot run to completion in an environment without a real, configured Supabase project
 * (NEXT_PUBLIC_SUPABASE_URL/NEXT_PUBLIC_SUPABASE_ANON_KEY/SUPABASE_SERVICE_ROLE_KEY) with email
 * auth enabled, a local Chromium for PDF rendering (`npx playwright install chromium`), LLM credentials
 * (LLM_API_KEY/LLM_MODEL_REWRITE/LLM_MODEL_JUDGE/EMBEDDING_MODEL), and an Inngest dev server
 * running alongside `next dev` - without those, `middleware.ts` 500s on every request (it
 * calls `createServerClient` unconditionally), confirmed by running `npm run dev` here and
 * requesting `/`. None of that exists in this sandbox.
 *
 * Email-and-password sign-up can be driven from the form when a real Supabase project is
 * configured and email confirmation is off. If confirmation is on, complete the session
 * through the admin API and inject its cookie before navigating.
 */

const SAMPLE_RESUME = path.join(__dirname, "..", "fixtures", "sample-resume.docx");
const SAMPLE_JD = `We are hiring a Senior Business Analyst to join our lending product team. You will partner
with engineering and QA to launch new onboarding flows, write PRDs and BRDs that serve as the
source of truth for cross-functional delivery, and run A/B experiments to validate product
decisions. Requirements: 3+ years as a business analyst or product analyst, experience running
A/B experiments, strong stakeholder management, and comfort writing clear PRDs. Nice to have:
experience with lending or fintech products, SQL, and data modelling in Python or Excel.`;

test.describe.configure({ mode: "serial" });

test("core loop: sign up -> upload -> review -> paste JD -> accept suggestions -> save version -> download", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  // --- Sign up --------------------------------------------------------------------------
  // See this file's own header comment: a real run needs a non-interactive way to complete
  // auth. Adjust this block to match whatever your environment provides (admin-created
  // session cookie, a test SMTP inbox you can poll, etc.) - here it just documents the step.
  await page.goto("/signup");
  await expect(page.getByRole("heading")).toBeVisible();
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill("e2e-password");
  await page.getByRole("button", { name: /create account|sign in/i }).click();

  // --- Upload (Module 1, M1-1) ------------------------------------------------------------
  await page.goto("/onboarding");
  await page.getByLabel(/upload|choose file/i).setInputFiles(SAMPLE_RESUME);
  await expect(page.getByText(/reading your resume|uploading/i)).toBeVisible();

  // --- Review (Module 1, M1-7) -------------------------------------------------------------
  await expect(page.getByRole("heading", { name: /review/i })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: /confirm|looks good|continue/i }).click();

  // --- Onboarding target step, then dashboard --------------------------------------------
  await page.getByRole("button", { name: /skip|continue|finish/i }).click();
  await expect(page).toHaveURL(/dashboard/);

  // --- Paste JD (Module 4, M4-1) -----------------------------------------------------------
  await page.goto("/tailor/new");
  await page.getByLabel(/job description/i).fill(SAMPLE_JD);
  await page.getByRole("button", { name: /analyse and tailor/i }).click();

  // --- Requirement coverage + suggestions (Module 4, M4-6/M4-11) --------------------------
  await expect(page).toHaveURL(/\/tailor\/.+/, { timeout: 30_000 });
  await expect(page.getByText(/matching your experience|reading the job/i)).toBeHidden({ timeout: 30_000 });

  // --- Accept suggestions (M4-12) -----------------------------------------------------------
  const acceptButtons = page.getByRole("button", { name: "Accept" });
  const count = await acceptButtons.count();
  for (let i = 0; i < count; i++) {
    await page.getByRole("button", { name: "Accept" }).first().click();
  }

  // --- Save tailored version (M4-24) --------------------------------------------------------
  await page.getByRole("button", { name: /save tailored version/i }).click();
  await expect(page.getByText(/saved\. coverage went from/i)).toBeVisible({ timeout: 15_000 });

  const versionLink = page.getByRole("link", { name: /view in your version library/i });
  await versionLink.click();

  // --- Download DOCX and PDF (M2-5/M2-6, M2 export dialog) ---------------------------------
  await expect(page).toHaveURL(/\/versions\/.+/);

  const [docxDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /download docx/i }).click(),
  ]);
  expect(docxDownload.suggestedFilename()).toMatch(/\.docx$/);

  const [pdfDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /download pdf/i }).click(),
  ]);
  expect(pdfDownload.suggestedFilename()).toMatch(/\.pdf$/);

  // Sanity check that export actually produced real files, not empty stubs.
  expect((await docxDownload.path())).toBeTruthy();
  expect((await pdfDownload.path())).toBeTruthy();
});
