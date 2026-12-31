// User-facing messages for backend error codes (see backend/app/services/uploads.py).

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const MESSAGES: Record<string, string> = {
  file_too_large: "This file is larger than 5 MB. Remove large images or save a smaller copy, then try again.",
  unsupported_file_type: "Only Word .docx or PDF files can be used. If you have an old .doc file, open it in Word and save it as .docx.",
  password_protected: "This file is password-protected. Remove the password, save, and upload it again.",
  invalid_docx: "We couldn't read this file. It may be damaged. Open it in Word, save a new copy, and try again.",
  invalid_pdf: "We couldn't read this PDF. It may be damaged. Try saving a new copy and uploading it again.",
  unreadable_pdf: "No text could be read from this PDF. If it's a scanned image, upload a Word .docx file instead.",
  empty_resume: "No text could be found in this file. If it's a scanned image, upload a text-based file instead.",
  not_authenticated: "Please sign in to continue.",
  invalid_token: "Your session has expired. Please sign in again.",
  auth_not_configured: "Sign-in isn't set up on the server yet.",
  not_found: "We couldn't find that resume. It may have been removed, or it belongs to another account.",
  invalid_correction: "That change couldn't be saved. Reload the page and try again.",
  network_error: "We couldn't reach the server. Check your connection and try again.",
  jd_too_short: "That job description is too short. Paste the full posting, at least 100 characters.",
  jd_too_long: "That job description is longer than 15,000 characters. Remove the company boilerplate and try again.",
  empty_url: "Paste a job posting link first.",
  invalid_url: "That doesn't look like a web link we can read. Paste the full https:// link, or paste the text instead.",
  fetch_failed: "We couldn't reach that page. Check the link, or paste the text instead.",
  unsupported_content: "That link doesn't point to a page we can read. Paste the text instead.",
  job_not_ready: "We're still reading the job description. Try again in a moment.",
  jd_not_recognized: "This doesn't look like a job description. Paste the full posting, including requirements and responsibilities.",
  unknown_requirement: "That requirement no longer exists. Reload the page and try again.",
  empty_requirement: "Type a requirement before adding it.",
  requirement_too_long: "Keep each requirement under 200 characters.",
  duplicate_requirement: "That requirement is already in the list.",
  too_many_requirements: "The list can hold up to 100 requirements. Remove some before adding more.",
  requirement_supported: "Your resume already supports this requirement, so there's nothing to add.",
  statement_too_long: "Keep your own words under 500 characters.",
  empty_message: "Type a message before sending.",
  message_too_long: "Keep messages under 2,000 characters.",
  nothing_unsupported: "Every requirement already has evidence or your own statement — nothing left to discuss.",
  llm_timeout: "The AI service took too long. Please try again.",
  llm_error: "The AI service couldn't finish. Please try again.",
  internal_error: "Something went wrong on our side. Please try again.",
  task_timeout: "This is taking longer than expected. Please try again.",
  no_suggestions: "Generate suggestions for this resume and job first.",
  no_recommendations: "Generate role suggestions for this resume first.",
  change_not_suggested: "One of your changes no longer matches a suggestion. Reload the page and try again.",
  export_failed: "Could not prepare your résumé as a PDF. Please try again.",
  version_locked: "This version is locked because it's linked to a submitted application. Duplicate it to make further changes.",
};

const FALLBACK = "Something went wrong. Please try again.";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export function messageFor(error: unknown): string {
  if (error instanceof ApiError) return MESSAGES[error.code] ?? FALLBACK;
  return FALLBACK;
}

/** Checks the browser can make before uploading; the server checks again. */
export function checkFileBeforeUpload(file: File): string | null {
  if (!/\.(docx|pdf)$/i.test(file.name)) return MESSAGES.unsupported_file_type;
  if (file.size > MAX_UPLOAD_BYTES) return MESSAGES.file_too_large;
  if (file.size === 0) return MESSAGES.invalid_docx;
  return null;
}
