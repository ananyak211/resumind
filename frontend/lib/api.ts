import { getAccessToken } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import type {
  ApplicationStatus,
  ChatSession,
  EvidenceView,
  Job,
  LibraryVersion,
  ProfileUpdate,
  Resume,
  ResumeSummary,
  SuggestionsResult,
  Task,
  TaskAccepted,
  TitleRecommendations,
  VersionCreate,
  VersionResponse,
} from "@/lib/types";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

/** Every call needs the bearer token; the API has no cookie session to fall back on. */
async function fetchWithAuth(path: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  try {
    return await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "network_error");
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetchWithAuth(path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.error?.code ?? "unknown_error");
  }
  return (await response.json()) as T;
}

export function uploadResume(file: File): Promise<Resume> {
  const form = new FormData();
  form.append("file", file);
  return request<Resume>("/resumes", { method: "POST", body: form });
}

export function getJob(id: string): Promise<Job> {
  return request<Job>(`/jobs/${encodeURIComponent(id)}`);
}

export function getResume(id: string): Promise<Resume> {
  return request<Resume>(`/resumes/${encodeURIComponent(id)}`);
}

export function updateProfile(id: string, update: ProfileUpdate): Promise<Resume> {
  return request<Resume>(`/resumes/${encodeURIComponent(id)}/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(update),
  });
}

export function createJob(
  resumeId: string,
  text: string,
  company: string,
): Promise<TaskAccepted & { job_id: string; duplicate: boolean }> {
  return request("/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resume_id: resumeId, text, company }),
  });
}

/** Pulls the text off a pasted job-posting link; just pre-fills the form, nothing is saved. */
export function fetchJobUrl(url: string): Promise<{ text: string; suggested_company: string | null }> {
  return request("/jobs/fetch-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
}

export function editRequirements(jobId: string, edit: { remove?: string[]; add?: string[] }): Promise<Job> {
  return request<Job>(`/jobs/${encodeURIComponent(jobId)}/requirements`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(edit),
  });
}

function pairPath(resumeId: string, jobId: string): string {
  return `/resumes/${encodeURIComponent(resumeId)}/jobs/${encodeURIComponent(jobId)}`;
}

export function getEvidence(resumeId: string, jobId: string): Promise<EvidenceView> {
  return request<EvidenceView>(`${pairPath(resumeId, jobId)}/evidence`);
}

export function startEvidence(resumeId: string, jobId: string): Promise<TaskAccepted> {
  return request<TaskAccepted>(`${pairPath(resumeId, jobId)}/evidence`, { method: "POST" });
}

/** The user's own words. Sent as typed; the server stores it verbatim and never passes it to AI. */
export function saveStatement(resumeId: string, jobId: string, requirementId: string, text: string): Promise<EvidenceView> {
  return request<EvidenceView>(`${pairPath(resumeId, jobId)}/statements`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ statements: { [requirementId]: text } }),
  });
}

export function getChat(resumeId: string, jobId: string): Promise<ChatSession> {
  return request<ChatSession>(`${pairPath(resumeId, jobId)}/chat`);
}

export function sendChatMessage(resumeId: string, jobId: string, message: string): Promise<ChatSession> {
  return request<ChatSession>(`${pairPath(resumeId, jobId)}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
}

export function startSuggestions(resumeId: string, jobId: string): Promise<TaskAccepted> {
  return request<TaskAccepted>("/suggestions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resume_id: resumeId, job_id: jobId }),
  });
}

export function getTask<T>(taskId: string): Promise<Task<T>> {
  return request<Task<T>>(`/tasks/${encodeURIComponent(taskId)}`);
}

/** Poll a background task until it finishes. Rejects with the task's error code if it failed. */
export async function waitForTask<T>(
  accepted: TaskAccepted,
  { intervalMs = 1000, timeoutMs = 180_000 }: { intervalMs?: number; timeoutMs?: number } = {},
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const task = await getTask<T>(accepted.task_id);
    if (task.status === "succeeded") return task.result as T;
    if (task.status === "failed") throw new ApiError(0, task.error?.code ?? "unknown_error");
    if (Date.now() > deadline) throw new ApiError(0, "task_timeout");
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

export function getSuggestions(resumeId: string, jobId: string): Promise<SuggestionsResult> {
  return request<SuggestionsResult>(`${pairPath(resumeId, jobId)}/suggestions`);
}

/**
 * The download endpoint needs the same bearer token as everything else, so a plain `<a href>`
 * can't reach it (link navigation sends no auth header). Fetch it as a blob with auth attached,
 * then hand back a filename and an object URL the caller can click through or revoke.
 */
export async function downloadVersion(versionId: string): Promise<{ url: string; filename: string }> {
  const response = await fetchWithAuth(`/versions/${encodeURIComponent(versionId)}/download`);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.error?.code ?? "unknown_error");
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const filename = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? "resume-tailored.docx";
  return { url: URL.createObjectURL(await response.blob()), filename };
}

export function createVersion(body: VersionCreate): Promise<VersionResponse> {
  return request<VersionResponse>("/versions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// --- Resume Library -----------------------------------------------------------------

export function listResumes(): Promise<ResumeSummary[]> {
  return request<ResumeSummary[]>("/resumes");
}

export function listVersions(): Promise<LibraryVersion[]> {
  return request<LibraryVersion[]>("/versions");
}

export function getVersion(versionId: string): Promise<VersionResponse> {
  return request<VersionResponse>(`/versions/${encodeURIComponent(versionId)}`);
}

export function duplicateVersion(versionId: string): Promise<VersionResponse> {
  return request<VersionResponse>(`/versions/${encodeURIComponent(versionId)}/duplicate`, { method: "POST" });
}

export function setApplicationStatus(versionId: string, appStatus: ApplicationStatus): Promise<VersionResponse> {
  return request<VersionResponse>(`/versions/${encodeURIComponent(versionId)}/application-status`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: appStatus }),
  });
}

// --- Roles for you --------------------------------------------------------------------

export function startRecommendTitles(resumeId: string): Promise<TaskAccepted> {
  return request<TaskAccepted>(`/resumes/${encodeURIComponent(resumeId)}/roles`, { method: "POST" });
}

export function getRecommendedTitles(resumeId: string): Promise<TitleRecommendations> {
  return request<TitleRecommendations>(`/resumes/${encodeURIComponent(resumeId)}/roles`);
}
