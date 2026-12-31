import { NextResponse } from "next/server";

import { inngest } from "@/lib/inngest";
import { createClient } from "@/lib/supabase/server";
import { ownerPath } from "@/lib/types/storage";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // PRD M1-1

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

function sourceFormatFromFilename(filename: string): "docx" | "pdf" | null {
  const extension = filename.toLowerCase().split(".").pop();
  if (extension === "docx") return "docx";
  if (extension === "pdf") return "pdf";
  return null;
}

/** GET /api/resumes: the user's resumes, most recent first - used by the dashboard's master
 * resume card and the editor to find "the" current resume until Module 1's M1-11 (multiple
 * masters per user) ships. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const { data, error } = await supabase.from("resumes").select("*").order("created_at", { ascending: false });
  if (error) return errorResponse(500, "internal_error", "Could not load your resumes.");

  return NextResponse.json({ resumes: data ?? [] });
}

/** POST /api/resumes (PRD 16.5, M1-1/M1-2): stores the original untouched, creates the
 * `resumes` row, and hands off the actual parsing to an Inngest job - the real validation
 * (type sniffing, password-protection, page count) happens there, in the document service;
 * this route only does the cheap checks that are wasteful to skip (size, obvious extension). */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return errorResponse(401, "not_authenticated", "Please sign in to continue.");

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return errorResponse(422, "empty_file", "No file was uploaded.");
  if (file.size > MAX_UPLOAD_BYTES) {
    return errorResponse(413, "file_too_large", "This file is larger than 5 MB. Try a smaller copy.");
  }
  if (file.size === 0) return errorResponse(422, "empty_file", "This file is empty.");

  const sourceFormat = sourceFormatFromFilename(file.name);
  if (!sourceFormat) {
    return errorResponse(422, "unsupported_file_type", "Only DOCX or PDF files are supported.");
  }

  const { data: resume, error: insertError } = await supabase
    .from("resumes")
    .insert({ user_id: user.id, title: file.name, source_format: sourceFormat, mode: "native" })
    .select("id")
    .single();
  if (insertError || !resume) return errorResponse(500, "internal_error", "Could not create the resume.");

  const path = ownerPath(user.id, `${resume.id}.${sourceFormat}`);
  const { error: uploadError } = await supabase.storage.from("originals").upload(path, file, {
    contentType: file.type || undefined,
    upsert: false,
  });
  if (uploadError) {
    await supabase.from("resumes").delete().eq("id", resume.id);
    return errorResponse(500, "internal_error", "Could not store the uploaded file.");
  }

  await supabase.from("resumes").update({ original_path: path }).eq("id", resume.id);

  await inngest.send({ name: "resume/uploaded", data: { resumeId: resume.id, userId: user.id } });

  return NextResponse.json({ id: resume.id, parse_status: "pending" }, { status: 201 });
}
