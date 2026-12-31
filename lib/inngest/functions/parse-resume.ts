import "server-only";

import { NonRetriableError } from "inngest";

import { extractFacts } from "@/lib/llm/fact-extraction";
import { DocError, parseContentOrThrow, parseResume } from "@/lib/doc";
import { inngest } from "@/lib/inngest";
import { createAdminClient } from "@/lib/supabase/admin";
import { ownerPath } from "@/lib/types/storage";

/**
 * Module 1's parse job (PRD 17.1 step 1, M1-3/M1-4/M1-6): downloads the original upload,
 * validates and structures it (lib/doc), builds the fact ledger (P1), and writes the first
 * master version. Triggered by POST /api/resumes after it stores the original and creates the
 * `resumes` row.
 */
export const parseResumeFunction = inngest.createFunction(
  { id: "parse-resume", retries: 2, triggers: { event: "resume/uploaded" } },
  async ({ event, step }) => {
    const { resumeId, userId } = event.data as { resumeId: string; userId: string };
    const supabase = createAdminClient();

    const resume = await step.run("load-resume", async () => {
      const { data, error } = await supabase.from("resumes").select("*").eq("id", resumeId).single();
      if (error || !data) throw new NonRetriableError(`Resume ${resumeId} not found`);
      return data;
    });

    const fileBytes = await step.run("download-original", async () => {
      const { data, error } = await supabase.storage.from("originals").download(resume.original_path);
      if (error || !data) throw new Error(`Could not download original for resume ${resumeId}`);
      return Buffer.from(await data.arrayBuffer()).toString("base64");
    });

    // An upload that fails validation (wrong type, too large, password-protected, empty,
    // image-only - PRD section 4) comes back as a value rather than a thrown error: retrying it
    // can never succeed, and Inngest re-serializes thrown errors so their code would be lost.
    const outcome = await step
      .run("parse-document", async () => {
        try {
          const result = await parseResume(new Uint8Array(Buffer.from(fileBytes, "base64")));
          return { ok: true as const, ...result, content: parseContentOrThrow(result.content) };
        } catch (error) {
          if (error instanceof DocError) return { ok: false as const, code: error.code, message: error.message };
          throw error;
        }
      })
      .catch(() => ({ ok: false as const, code: "internal_error", message: "Something went wrong reading this file. Try again." }));

    if (!outcome.ok) {
      await step.run("record-parse-failure", async () => {
        await supabase
          .from("resumes")
          .update({ parse_status: "failed", parse_error: { code: outcome.code, message: outcome.message } })
          .eq("id", resumeId);
      });
      throw new NonRetriableError(outcome.message);
    }
    const parsed = outcome;

    const versionId: string = await step.run("create-master-version", async () => {
      const { data, error } = await supabase
        .from("resume_versions")
        .insert({
          resume_id: resumeId,
          kind: "master",
          content: { ...parsed.content, review_warnings: parsed.warnings },
        })
        .select("id")
        .single();
      if (error || !data) throw new Error(`Could not create master version for resume ${resumeId}`);
      return data.id;
    });

    await step.run("update-resume-pointer", async () => {
      const { error } = await supabase
        .from("resumes")
        .update({ mode: parsed.mode, current_master_version_id: versionId, parse_status: "ready" })
        .eq("id", resumeId);
      if (error) throw new Error(`Could not update resume ${resumeId}`);
    });

    const facts = await step.run("extract-facts", () => extractFacts(parsed.content, userId));

    await step.run("save-facts", async () => {
      await supabase.from("facts").delete().eq("resume_id", resumeId); // "refreshes the fact ledger"
      if (facts.length === 0) return;
      const { error } = await supabase
        .from("facts")
        .insert(facts.map((f: (typeof facts)[number]) => ({ ...f, resume_id: resumeId })));
      if (error) throw new Error(`Could not save facts for resume ${resumeId}`);
    });

    return { resumeId, versionId, mode: parsed.mode, factCount: facts.length };
  },
);

/** Where the original upload is stored (bucket "originals", PRD 15 / 0018_storage_buckets.sql). */
export function originalStoragePath(userId: string, resumeId: string, extension: string): string {
  return ownerPath(userId, `${resumeId}.${extension}`);
}
