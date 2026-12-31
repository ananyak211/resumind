import { Inngest } from "inngest";

/** The Inngest client. Functions (parse, analyse, tailor, export, recommendations refresh,
 * reminders - PRD 16.1) are registered in app/api/inngest/route.ts as they're built; none exist
 * yet in Milestone 0. */
export const inngest = new Inngest({ id: "resumind" });
