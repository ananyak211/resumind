"use client";

import type {
  AnalysisIssue,
  Application,
  ApplicationEvent,
  ApplicationStatus,
  Clarification,
  Contacts,
  CoverLetter,
  CoverLetterLength,
  CoverLetterTone,
  Interview,
  Job,
  JobRequirement,
  MatchReport,
  PracticeFeedbackOutput,
  PrepSet,
  ResumeContent,
  ResumeVersion,
  Suggestion,
  TailorSession,
} from "@/lib/types";
import type { BulletDiff } from "@/lib/versions/diff";

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function handle<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiClientError(response.status, body?.error?.code ?? "unknown_error", body?.error?.message ?? "Something went wrong.");
  }
  return body as T;
}

export function uploadResume(file: File): Promise<{ id: string; parse_status: string }> {
  const form = new FormData();
  form.append("file", file);
  return fetch("/api/resumes", { method: "POST", body: form }).then(handle<{ id: string; parse_status: string }>);
}

export function listResumes() {
  return fetch("/api/resumes").then(handle<{ resumes: { id: string; title: string; created_at: string }[] }>);
}

export function getResume(id: string) {
  return fetch(`/api/resumes/${id}`).then(handle<{ resume: Record<string, unknown>; version: Record<string, unknown> | null }>);
}

export function getResumeFacts(id: string) {
  return fetch(`/api/resumes/${id}/facts`).then(handle<{ facts: { bullet_id: string; type: string; value: string }[] }>);
}

export function confirmResumeReview(id: string, content: unknown) {
  return fetch(`/api/resumes/${id}/review`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  }).then(handle<{ versionId: string; factCount: number }>);
}

export function saveResumeContent(id: string, content: unknown) {
  return fetch(`/api/resumes/${id}/content`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  }).then(handle<{ versionId: string; factCount: number }>);
}

export function exportVersion(
  versionId: string,
  options: { format: "docx" | "pdf"; template?: "classic" | "modern" | "compact"; file_name?: string },
) {
  return fetch(`/api/versions/${versionId}/export`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(options),
  }).then(
    handle<{
      url: string;
      fileName: string;
      warnings: { message: string; applied: boolean }[];
      fidelity: { pages_before: number; pages_after: number; changed: boolean } | null;
    }>,
  );
}

export function getProfile() {
  return fetch("/api/profile").then(handle<{ id: string; full_name: string | null; target_roles: string[]; locations: string[]; experience_level: string | null }>);
}

export function getDashboard() {
  return fetch("/api/dashboard").then(
    handle<{
      resume: { id: string; title: string; created_at: string; mode: string; source_format: string; last_analyzed_at: string | null } | null;
      score: number | null;
      recent_versions: { id: string; label: string | null; coverage_before: number | null; coverage_after: number | null; created_at: string; jobs: { company: string | null; title: string | null } | null }[];
      application_counts: Record<string, number>;
      follow_up_count: number;
      upcoming_interviews: {
        id: string;
        round: string | null;
        scheduled_at: string | null;
        interviewer: string | null;
        applications: { id: string; job_id: string; jobs: { title: string | null; company: string | null } | null } | null;
      }[];
    }>,
  );
}

export function updateProfile(update: unknown) {
  return fetch("/api/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(update),
  }).then(handle<Record<string, unknown>>);
}

// Module 4 (PRD 16.5)

export function listJobs() {
  return fetch("/api/jobs").then(handle<{ jobs: { id: string; title: string | null; company: string | null; created_at: string }[] }>);
}

// Module 8 (PRD 16.5)

export function getJobRecommendations() {
  return fetch("/api/job-recommendations").then(handle<{ recommendations: (Job & { saved: boolean })[] }>);
}

export function dismissJobRecommendation(jobId: string) {
  return fetch(`/api/jobs/${jobId}/dismiss`, { method: "POST" }).then(handle<{ id: string; dismissed: boolean }>);
}

export function saveJobRecommendation(jobId: string) {
  return fetch(`/api/jobs/${jobId}/save`, { method: "POST" }).then(handle<{ application_id: string; already_saved: boolean }>);
}

export function fetchJobPosting(url: string) {
  return fetch("/api/jobs/fetch-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  }).then(handle<{ raw_text: string; company: string | null }>);
}

export function createJob(input: { raw_text: string; title?: string; company?: string; url?: string }) {
  return fetch("/api/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }).then(handle<{ id: string }>);
}

export function getJob(id: string) {
  return fetch(`/api/jobs/${id}`).then(handle<{ job: Job; requirements: JobRequirement[] }>);
}

export function createTailorSession(input: { base_version_id: string; job_id: string }) {
  return fetch("/api/tailor-sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }).then(handle<{ id: string }>);
}

export function getTailorSession(id: string) {
  return fetch(`/api/tailor-sessions/${id}`).then(
    handle<{
      session: TailorSession;
      job: Job | null;
      suggestions: Suggestion[];
      clarifications: Clarification[];
      base_content: ResumeContent | null;
      requirements: JobRequirement[];
    }>,
  );
}

export function decideSuggestion(
  id: string,
  decision: { status: "accepted" } | { status: "rejected" } | { status: "edited"; user_text: string } | { status: "pending" },
) {
  return fetch(`/api/suggestions/${id}/decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(decision),
  }).then(handle<{ id: string; status: string; warning: { rule: string; detail?: string } | null }>);
}

export function regenerateSuggestion(id: string, instruction?: string) {
  return fetch(`/api/suggestions/${id}/regenerate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ instruction }),
  }).then(handle<{ id: string; dropped: boolean; proposed_text?: string; reason?: string }>);
}

export function answerClarification(
  id: string,
  answer: { answered: false } | { answered: true; what: string; where: string; when: string; result?: string },
) {
  return fetch(`/api/clarifications/${id}/answer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(answer),
  }).then(handle<{ id: string; status: string }>);
}

export function finalizeTailorSession(sessionId: string, label?: string) {
  return fetch(`/api/tailor-sessions/${sessionId}/finalize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ label }),
  }).then(handle<{ version_id: string; label: string; coverage_before: number; coverage_after: number }>);
}

export type { MatchReport };

// Module 7 (PRD 16.5)

export interface VersionListItem extends ResumeVersion {
  jobs: { id: string; company: string | null; title: string | null } | null;
  applications: { status: string }[];
}

export function listVersions(filters: { type?: "master" | "tailored"; company?: string; from?: string; to?: string; q?: string } = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return fetch(`/api/versions${query ? `?${query}` : ""}`).then(handle<{ versions: VersionListItem[] }>);
}

export function getVersion(id: string) {
  return fetch(`/api/versions/${id}`).then(
    handle<{
      version: ResumeVersion;
      job: Job | null;
      diff: BulletDiff[];
      suggestions: Suggestion[];
      cover_letter: CoverLetter | null;
      application: Application | null;
    }>,
  );
}

export function renameVersion(id: string, label: string) {
  return fetch(`/api/versions/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ label }),
  }).then(handle<{ id: string; label: string }>);
}

export function deleteVersion(id: string) {
  return fetch(`/api/versions/${id}`, { method: "DELETE" }).then(handle<{ id: string; deleted: boolean }>);
}

export function duplicateVersion(id: string, jobId: string) {
  return fetch(`/api/versions/${id}/duplicate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ job_id: jobId }),
  }).then(handle<{ session_id: string }>);
}

// Module 3 (PRD 16.5)

export function getAnalysis(resumeId: string) {
  return fetch(`/api/resumes/${resumeId}/analysis`).then(
    handle<{ issues: AnalysisIssue[]; score: number; has_run: boolean; last_analyzed_at: string | null }>,
  );
}

export function runAnalysis(resumeId: string) {
  return fetch(`/api/resumes/${resumeId}/analysis`, { method: "POST" }).then(handle<{ started: boolean }>);
}

export function fixIssueWithAi(issueId: string) {
  return fetch(`/api/analysis-issues/${issueId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "fix_with_ai" }),
  }).then(handle<{ needs_input: boolean; question?: string; proposed?: string }>);
}

export function answerIssueClarification(issueId: string, answer: string) {
  return fetch(`/api/analysis-issues/${issueId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "answer_clarification", answer }),
  }).then(handle<{ needs_input: boolean; question?: string; proposed?: string }>);
}

export function acceptIssueFix(issueId: string, text?: string) {
  return fetch(`/api/analysis-issues/${issueId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "accept", text }),
  }).then(handle<{ id: string; status: string }>);
}

export function dismissIssue(issueId: string) {
  return fetch(`/api/analysis-issues/${issueId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "dismiss" }),
  }).then(handle<{ id: string; status: string }>);
}

// Module 5 (PRD 16.5)

export interface AssistantProposedChange {
  bullet_id: string;
  original: string;
  proposed: string;
  reason: string;
  cited_fact_ids: string[];
  validation_status: "pass" | "block";
  validation_detail: string | null;
}

export interface AssistantTurnDone {
  reply: string;
  mode: "answer" | "edits" | "refused";
  proposed_changes: AssistantProposedChange[];
}

/** POST /api/assistant (M5-7): the route streams SSE events (`status` while it works, one
 * final `done` or `error`). This reads the stream directly rather than going through `handle`
 * (which expects one JSON body), parsing each `data: {...}\n\n` frame as it arrives and
 * calling `onStatus` for every status frame before resolving with the final payload. */
export async function sendAssistantMessage(
  contextType: "resume" | "tailor_session",
  contextId: string,
  instruction: string,
  onStatus?: (text: string) => void,
): Promise<AssistantTurnDone> {
  const response = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ context_type: contextType, context_id: contextId, instruction }),
  });
  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => null);
    throw new ApiClientError(response.status, body?.error?.code ?? "unknown_error", body?.error?.message ?? "Something went wrong.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let separatorIndex: number;
    while ((separatorIndex = buffer.indexOf("\n\n")) !== -1) {
      const frame = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      if (!frame.startsWith("data: ")) continue;

      const event = JSON.parse(frame.slice("data: ".length)) as
        | { type: "status"; text: string }
        | ({ type: "done" } & AssistantTurnDone)
        | { type: "error"; message: string };

      if (event.type === "status") onStatus?.(event.text);
      else if (event.type === "done") return event;
      else throw new ApiClientError(500, "assistant_error", event.message);
    }
  }

  throw new ApiClientError(500, "assistant_error", "The assistant's reply was interrupted.");
}

export function getAssistantHistory(contextType: "resume" | "tailor_session", contextId: string) {
  return fetch(`/api/assistant?context_type=${contextType}&context_id=${contextId}`).then(
    handle<{ messages: { id: string; role: "user" | "assistant"; content: string; created_at: string }[]; usage_this_month: number }>,
  );
}

export function clearAssistantChat(contextType: "resume" | "tailor_session", contextId: string) {
  return fetch(`/api/assistant?context_type=${contextType}&context_id=${contextId}`, { method: "DELETE" }).then(handle<{ cleared: boolean }>);
}

// Module 6 (PRD 16.5)

export function listCoverLetters() {
  return fetch("/api/cover-letters").then(handle<{ cover_letters: CoverLetter[] }>);
}

export function createCoverLetter(input: {
  job_id: string;
  version_id?: string;
  hiring_manager_name?: string;
  why_this_company?: string;
  tone: CoverLetterTone;
  length: CoverLetterLength;
}) {
  return fetch("/api/cover-letters", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }).then(handle<{ cover_letter: CoverLetter }>);
}

export function getCoverLetter(id: string) {
  return fetch(`/api/cover-letters/${id}`).then(handle<{ cover_letter: CoverLetter; job: Job | null }>);
}

export function updateCoverLetter(id: string, content: string) {
  return fetch(`/api/cover-letters/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  }).then(handle<{ id: string; content: string }>);
}

export function regenerateCoverLetterParagraph(id: string, paragraphIndex: number, instruction?: string) {
  return fetch(`/api/cover-letters/${id}/regenerate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paragraph_index: paragraphIndex, instruction }),
  }).then(handle<{ id: string; content: string }>);
}

export function exportCoverLetter(id: string, format: "docx" | "pdf") {
  return fetch(`/api/cover-letters/${id}/export`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format }),
  }).then(handle<{ url: string; fileName: string; pages: number }>);
}

// Module 9 (PRD 16.5)

export interface ApplicationListItem extends Application {
  jobs: { id: string; title: string | null; company: string | null; location: string | null } | null;
}

export function listApplications() {
  return fetch("/api/applications").then(handle<{ applications: ApplicationListItem[] }>);
}

export function createApplication(input: {
  job_id?: string;
  raw_text?: string;
  company?: string;
  title?: string;
  version_id?: string;
  source?: string;
}) {
  return fetch("/api/applications", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }).then(handle<{ application: Application }>);
}

export function updateApplicationStatus(id: string, status: ApplicationStatus) {
  return fetch("/api/applications", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, status }),
  }).then(handle<{ id: string; status: ApplicationStatus }>);
}

export function getApplication(id: string) {
  return fetch(`/api/applications/${id}`).then(
    handle<{
      application: Application;
      job: Job | null;
      version: Pick<ResumeVersion, "id" | "label" | "coverage_before" | "coverage_after"> | null;
      cover_letter: Pick<CoverLetter, "id" | "tone" | "length"> | null;
      events: ApplicationEvent[];
      interviews: Interview[];
    }>,
  );
}

export function updateApplication(
  id: string,
  update: { applied_on?: string | null; source?: string | null; contacts?: Contacts | null; notes?: string | null },
) {
  return fetch(`/api/applications/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(update),
  }).then(handle<{ id: string }>);
}

export function addInterview(applicationId: string, input: { round?: string; scheduled_at?: string; interviewer?: string }) {
  return fetch(`/api/applications/${applicationId}/interviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }).then(handle<{ interview: Interview }>);
}

// Module 10 (PRD 16.5)

export function getInterviewPrep(interviewId: string) {
  return fetch(`/api/interviews/${interviewId}/prep`).then(handle<{ prep_set: PrepSet | null }>);
}

export function generateInterviewPrep(interviewId: string) {
  return fetch(`/api/interviews/${interviewId}/prep`, { method: "POST" }).then(handle<{ prep_set: PrepSet }>);
}

export function practiceInterviewAnswer(question: string, answer: string) {
  return fetch("/api/interview-prep/practice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, answer }),
  }).then(handle<{ feedback: PracticeFeedbackOutput }>);
}

// Module 11 (PRD 16.5)

export interface InsightsResponse {
  has_enough_data: boolean;
  total_applications: number;
  funnel?: { status: string; count: number; conversion_rate: number }[];
  response_rate_by_role?: { group: string; responded: number; total: number; response_rate: number | null }[];
  response_rate_by_source?: { group: string; responded: number; total: number; response_rate: number | null }[];
  response_rate_by_coverage_band?: { group: string; responded: number; total: number; response_rate: number | null }[];
  weekly_activity?: { week: string; count: number }[];
  median_days_to_first_response?: number | null;
  most_missing_requirements?: { requirement: string; count: number }[];
  coverage_insight?: string | null;
}

export function getInsights(range?: { from?: string; to?: string }) {
  const params = new URLSearchParams();
  if (range?.from) params.set("from", range.from);
  if (range?.to) params.set("to", range.to);
  const query = params.toString();
  return fetch(`/api/insights${query ? `?${query}` : ""}`).then(handle<InsightsResponse>);
}

export function applyAssistantChange(
  contextType: "resume" | "tailor_session",
  contextId: string,
  change: Pick<AssistantProposedChange, "bullet_id" | "original" | "proposed" | "reason" | "cited_fact_ids">,
) {
  return fetch("/api/assistant/apply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ context_type: contextType, context_id: contextId, ...change }),
  }).then(handle<{ applied_to: string; version_id?: string; suggestion_id?: string }>);
}
