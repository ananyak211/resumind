import "server-only";

/**
 * M8-1: "source jobs from a job-listing API (for example JSearch, Adzuna or Jooble)". JSearch
 * (via RapidAPI) is the one chosen here - a single `JOBS_API_KEY` header is all it needs,
 * matching PRD 20 item 11's single env var (Adzuna needs an app_id *and* app_key, which
 * wouldn't fit that one var as cleanly). Behind the same "no key, no-op" pattern as every
 * other optional integration in this app (lib/analytics.ts, lib/email.ts).
 */

export interface ExternalJobListing {
  external_id: string;
  title: string | null;
  company: string | null;
  location: string | null;
  raw_text: string;
  url: string | null;
  posted_at: string | null;
}

interface JSearchResult {
  job_id: string;
  job_title: string | null;
  employer_name: string | null;
  job_city: string | null;
  job_country: string | null;
  job_description: string | null;
  job_apply_link: string | null;
  job_posted_at_datetime_utc: string | null;
}

export async function searchJobs(params: { role: string; location?: string }): Promise<ExternalJobListing[]> {
  const apiKey = process.env.JOBS_API_KEY;
  if (!apiKey) return [];

  const query = params.location ? `${params.role} in ${params.location}` : params.role;
  const url = new URL("https://jsearch.p.rapidapi.com/search");
  url.searchParams.set("query", query);
  url.searchParams.set("num_pages", "1");

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "X-RapidAPI-Key": apiKey, "X-RapidAPI-Host": "jsearch.p.rapidapi.com" },
    });
  } catch {
    return []; // PRD 18 edge case: "Recommendation API down: hide the section... rest of dashboard works"
  }
  if (!response.ok) return [];

  const body = (await response.json().catch(() => null)) as { data?: JSearchResult[] } | null;
  const results = body?.data ?? [];

  return results
    .filter((r) => r.job_description && r.job_description.length >= 50) // need enough text to analyse as a JD
    .map((r) => ({
      external_id: r.job_id,
      title: r.job_title,
      company: r.employer_name,
      location: [r.job_city, r.job_country].filter(Boolean).join(", ") || null,
      raw_text: r.job_description!,
      url: r.job_apply_link,
      posted_at: r.job_posted_at_datetime_utc,
    }));
}
