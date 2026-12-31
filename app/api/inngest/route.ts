import { serve } from "inngest/next";

import { inngest } from "@/lib/inngest";
import { analyzeJobFunction } from "@/lib/inngest/functions/analyze-job";
import { parseResumeFunction } from "@/lib/inngest/functions/parse-resume";
import { runAnalysisFunction } from "@/lib/inngest/functions/run-analysis";
import { refreshRecommendationsFunction } from "@/lib/inngest/functions/refresh-recommendations";
import { runTailorSessionFunction } from "@/lib/inngest/functions/run-tailor-session";
import { sendReminderEmailsFunction } from "@/lib/inngest/functions/send-reminder-emails";

// Parsing renders DOCX uploads in headless Chromium to check the page limit (lib/doc).
export const maxDuration = 60;

// Each Inngest-backed job (parse, analyse, tailor, export, recommendations refresh, reminders)
// is added here as its milestone builds it.
export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    parseResumeFunction,
    analyzeJobFunction,
    runTailorSessionFunction,
    runAnalysisFunction,
    sendReminderEmailsFunction,
    refreshRecommendationsFunction,
  ],
});
