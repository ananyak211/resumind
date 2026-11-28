import type { Block, Resume, Section, SuggestionsResult } from "@/lib/types";

const location = { paragraph_index: 0, table: null, run_indexes: [0] };

function block(id: string, text: string, kind: Block["kind"] = "bullet"): Block {
  return { id, kind, text, ...{ location } } as Block;
}

function section(partial: Partial<Section> & Pick<Section, "id" | "type">): Section {
  return {
    heading: null,
    detected_by: "style",
    confidence: 1,
    needs_review: false,
    review_reasons: [],
    roles: [],
    blocks: [],
    ...partial,
  };
}

/** Experience with one role, a skills section, and a wrongly detected "other" section. */
export function sampleResume(): Resume {
  return {
    id: "resume-1",
    filename: "jordan.docx",
    tree: {
      warnings: [],
      sections: [
        section({
          id: "sec-p0",
          type: "experience",
          heading: block("p0", "Work History", "section_heading"),
          detected_by: "text",
          confidence: 0.85,
          roles: [
            {
              id: "role-p1",
              header: [block("p1", "Engineer, Acme", "role_heading")],
              bullets: [block("p2", "Built billing APIs."), block("p3", "Python, SQL")],
            },
          ],
        }),
        section({
          id: "sec-p4",
          type: "skills",
          heading: block("p4", "Skills", "section_heading"),
          blocks: [block("p5", "Go, Kubernetes", "text")],
        }),
        section({
          id: "sec-p6",
          type: "other",
          heading: block("p6", "Professional Profile Statement", "section_heading"),
          confidence: 0.4,
          needs_review: true,
          review_reasons: ["Heading style found, but its text does not match a known section."],
          blocks: [block("p7", "Backend engineer focused on payments.", "text")],
        }),
      ],
    },
  };
}

import type { EvidenceItem, EvidenceView } from "@/lib/types";

function item(id: string, text: string, status: EvidenceItem["status"], extra: Partial<EvidenceItem> = {}): EvidenceItem {
  const prefix = id.split(".")[0];
  const category = ({ required_skills: "required", preferred_skills: "preferred", tools: "tool", user: "added" } as const)[
    prefix as "required_skills" | "preferred_skills" | "tools" | "user"
  ];
  return {
    requirement: { id, text, category, source: prefix === "user" ? "user" : "jd" },
    status,
    reason: status === "not_supported" ? "Not mentioned." : "Stated in the bullet.",
    supporting: [],
    statement: null,
    ...extra,
  };
}

export function sampleEvidence(overrides: Partial<EvidenceView> = {}): EvidenceView {
  return {
    resume_id: "resume-1",
    job_id: "job-1",
    mapped: true,
    items: [
      item("required_skills.0", "Strong Python", "matched", {
        supporting: [{ bullet_id: "p2", text: "Built billing APIs in Python." }],
      }),
      item("required_skills.1", "Experience designing REST APIs", "rephrasable", {
        supporting: [{ bullet_id: "p3", text: "Built internal HTTP services." }],
      }),
      item("preferred_skills.0", "Kubernetes", "not_supported"),
      item("tools.0", "Terraform", "not_supported"),
    ],
    ...overrides,
  };
}

export { item as evidenceItem };

/** Two suggestions against sampleResume()'s p2/p3 bullets. */
export function sampleSuggestionsResult(): SuggestionsResult {
  return {
    suggestions: [
      {
        bullet_id: "p2",
        original: "Built billing APIs.",
        suggested: "Built billing APIs in Python.",
        reason: "Names the required skill directly.",
        supporting_requirement: "Strong Python",
      },
      {
        bullet_id: "p3",
        original: "Python, SQL",
        suggested: "Python, SQL, PostgreSQL",
        reason: "Matches the job's PostgreSQL requirement.",
        supporting_requirement: "Experience with PostgreSQL",
      },
    ],
    not_supported: [{ id: "preferred_skills.0", text: "Kubernetes" }],
    discarded: 1,
    already_fits: 0,
    fits_well: false,
  };
}
