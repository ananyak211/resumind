import type { Application } from "@/lib/types/tracker";

/** M9-8: export the tracker to CSV. `jobOf`/`companyOf` resolve each application's joined job
 * fields, since `applications` itself only holds a `job_id`. */
export function applicationsToCsv(
  applications: Application[],
  jobOf: (jobId: string) => { title: string | null; company: string | null } | undefined,
): string {
  const header = ["Status", "Title", "Company", "Applied on", "Source", "Notes"];
  const rows = applications.map((app) => {
    const job = jobOf(app.job_id);
    return [app.status, job?.title ?? "", job?.company ?? "", app.applied_on ?? "", app.source ?? "", app.notes ?? ""];
  });

  const escape = (cell: string) => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
  return [header, ...rows].map((row) => row.map(escape).join(",")).join("\n");
}
