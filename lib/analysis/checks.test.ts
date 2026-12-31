import { describe, expect, it } from "vitest";

import {
  checkAtsStructuralRisks,
  checkContactEssentials,
  checkDateGaps,
  checkDurationMismatch,
  checkDutiesInsteadOfResults,
  checkLengthForExperience,
  checkMissingMetrics,
  checkTenseConsistency,
  checkUnusualSectionNames,
  checkVagueOutcomes,
  checkWeakOrPassiveVerbs,
} from "@/lib/analysis/checks";
import type { Bullet, Entry, ResumeContent, Section } from "@/lib/types/resume-content";

const TODAY = new Date("2026-03-15");
const ANCHOR = { paragraph: 0, runs: [0], style: "List Bullet", line_budget_chars: 100 };

function bullet(id: string, text: string): Bullet {
  return { id, text, anchor: ANCHOR };
}

function entry(overrides: Partial<Entry> & { bullets: Bullet[] }): Entry {
  return { id: "e1", title: "Analyst", org: "Acme", location: "", start: "2020-01", end: "present", ...overrides };
}

function section(overrides: Partial<Section> & { entries: Entry[] }): Section {
  return { id: "s1", kind: "experience", heading: "Experience", order: 0, ...overrides };
}

function content(sections: Section[], contactOverrides: Partial<ResumeContent["contact"]> = {}): ResumeContent {
  return {
    contact: { name: "Jordan Lee", email: "jordan@example.com", phone: "555-0100", location: "", links: ["linkedin.com/in/jordan"], ...contactOverrides },
    sections,
  };
}

describe("checkMissingMetrics (PRD 6 acceptance criterion)", () => {
  it("flags an Important issue quoting a bullet with no number", () => {
    const resume = content([section({ entries: [entry({ bullets: [bullet("b1", "Improved onboarding flow for new users")] })] })]);
    const issues = checkMissingMetrics(resume);
    expect(issues).toHaveLength(1);
    expect(issues[0].severity).toBe("important");
    expect(issues[0].found).toBe("Improved onboarding flow for new users");
    expect(issues[0].bullet_id).toBe("b1");
  });

  it("does not flag a bullet that already has a number", () => {
    const resume = content([section({ entries: [entry({ bullets: [bullet("b1", "Improved onboarding, cutting drop-off by 12%")] })] })]);
    expect(checkMissingMetrics(resume)).toHaveLength(0);
  });

  it("skips skills-section bullets", () => {
    const resume = content([section({ kind: "skills", heading: "Skills", entries: [entry({ bullets: [bullet("b1", "Python")] })] })]);
    expect(checkMissingMetrics(resume)).toHaveLength(0);
  });
});

describe("checkVagueOutcomes", () => {
  it("flags a bullet with a vague phrase", () => {
    const resume = content([section({ entries: [entry({ bullets: [bullet("b1", "Handled various tasks for the team")] })] })]);
    expect(checkVagueOutcomes(resume)).toHaveLength(1);
  });

  it("doesn't flag a specific bullet", () => {
    const resume = content([section({ entries: [entry({ bullets: [bullet("b1", "Migrated the billing service to Postgres")] })] })]);
    expect(checkVagueOutcomes(resume)).toHaveLength(0);
  });
});

describe("checkWeakOrPassiveVerbs", () => {
  it("flags a tier 1/2 verb (assisted, helped)", () => {
    const resume = content([section({ entries: [entry({ bullets: [bullet("b1", "Assisted the team with onboarding")] })] })]);
    expect(checkWeakOrPassiveVerbs(resume)).toHaveLength(1);
  });

  it("flags passive voice", () => {
    const resume = content([section({ entries: [entry({ bullets: [bullet("b1", "The project was completed by the team")] })] })]);
    expect(checkWeakOrPassiveVerbs(resume)).toHaveLength(1);
  });

  it("doesn't flag a strong active verb", () => {
    const resume = content([section({ entries: [entry({ bullets: [bullet("b1", "Led the migration to Postgres")] })] })]);
    expect(checkWeakOrPassiveVerbs(resume)).toHaveLength(0);
  });
});

describe("checkDutiesInsteadOfResults", () => {
  it("flags a bullet starting with 'Responsible for'", () => {
    const resume = content([section({ entries: [entry({ bullets: [bullet("b1", "Responsible for onboarding new hires")] })] })]);
    expect(checkDutiesInsteadOfResults(resume)).toHaveLength(1);
  });

  it("doesn't flag a result-oriented bullet", () => {
    const resume = content([section({ entries: [entry({ bullets: [bullet("b1", "Cut onboarding time from 2 weeks to 3 days")] })] })]);
    expect(checkDutiesInsteadOfResults(resume)).toHaveLength(0);
  });
});

describe("checkTenseConsistency", () => {
  it("flags a role mixing past and present tense bullets", () => {
    const resume = content([
      section({ entries: [entry({ bullets: [bullet("b1", "Managed a team of 5"), bullet("b2", "Leads weekly planning")] })] }),
    ]);
    expect(checkTenseConsistency(resume)).toHaveLength(1);
  });

  it("doesn't flag a role with consistent tense", () => {
    const resume = content([
      section({ entries: [entry({ bullets: [bullet("b1", "Managed a team of 5"), bullet("b2", "Shipped the new onboarding flow")] })] }),
    ]);
    expect(checkTenseConsistency(resume)).toHaveLength(0);
  });
});

describe("checkDateGaps", () => {
  it("flags a gap over 6 months between two experience entries", () => {
    const resume = content([
      section({
        entries: [
          entry({ id: "e1", title: "Role A", start: "2018-01", end: "2018-06", bullets: [] }),
          entry({ id: "e2", title: "Role B", start: "2019-06", end: "present", bullets: [] }),
        ],
      }),
    ]);
    expect(checkDateGaps(resume, TODAY)).toHaveLength(1);
  });

  it("doesn't flag a short gap", () => {
    const resume = content([
      section({
        entries: [
          entry({ id: "e1", title: "Role A", start: "2018-01", end: "2018-06", bullets: [] }),
          entry({ id: "e2", title: "Role B", start: "2018-08", end: "present", bullets: [] }),
        ],
      }),
    ]);
    expect(checkDateGaps(resume, TODAY)).toHaveLength(0);
  });
});

describe("checkDurationMismatch", () => {
  it("flags a duration claim bigger than the role's actual span", () => {
    const resume = content([
      section({ entries: [entry({ start: "2024-01", end: "present", bullets: [bullet("b1", "5 years leading platform engineering")] })] }),
    ]);
    expect(checkDurationMismatch(resume, TODAY)).toHaveLength(1);
  });

  it("doesn't flag a duration claim that matches", () => {
    const resume = content([
      section({ entries: [entry({ start: "2020-01", end: "present", bullets: [bullet("b1", "6 years leading platform engineering")] })] }),
    ]);
    expect(checkDurationMismatch(resume, TODAY)).toHaveLength(0);
  });
});

describe("checkContactEssentials", () => {
  it("flags missing email, phone and LinkedIn independently", () => {
    const resume = content([], { email: "", phone: "", links: [] });
    const issues = checkContactEssentials(resume);
    expect(issues.map((i) => i.checkId).sort()).toEqual(["missing_email", "missing_linkedin", "missing_phone"]);
    expect(issues.find((i) => i.checkId === "missing_email")?.severity).toBe("critical");
  });

  it("flags nothing when all three are present", () => {
    expect(checkContactEssentials(content([]))).toHaveLength(0);
  });
});

describe("checkLengthForExperience", () => {
  it("flags a long resume for someone with under 10 years' experience", () => {
    const longBullet = "A".repeat(500);
    const bullets = Array.from({ length: 20 }, (_, i) => bullet(`b${i}`, longBullet));
    const resume = content([section({ entries: [entry({ start: "2023-01", end: "present", bullets })] })]);
    expect(checkLengthForExperience(resume, TODAY)).toHaveLength(1);
  });

  it("doesn't flag a short resume", () => {
    const resume = content([section({ entries: [entry({ start: "2023-01", end: "present", bullets: [bullet("b1", "Short bullet")] })] })]);
    expect(checkLengthForExperience(resume, TODAY)).toHaveLength(0);
  });

  it("doesn't flag a long resume for 10+ years of experience", () => {
    const longBullet = "A".repeat(500);
    const bullets = Array.from({ length: 10 }, (_, i) => bullet(`b${i}`, longBullet));
    const resume = content([section({ entries: [entry({ start: "2010-01", end: "present", bullets })] })]);
    expect(checkLengthForExperience(resume, TODAY)).toHaveLength(0);
  });
});

describe("checkUnusualSectionNames", () => {
  it("flags an unconventional heading", () => {
    const resume = content([section({ heading: "My Journey", entries: [] })]);
    expect(checkUnusualSectionNames(resume)).toHaveLength(1);
  });

  it("doesn't flag a conventional heading", () => {
    const resume = content([section({ heading: "Experience", entries: [] })]);
    expect(checkUnusualSectionNames(resume)).toHaveLength(0);
  });
});

describe("checkAtsStructuralRisks", () => {
  it("flags each true risk independently", () => {
    const issues = checkAtsStructuralRisks({ has_tables: true, has_images: true, has_header_footer_content: true });
    expect(issues).toHaveLength(3);
  });

  it("flags nothing when every risk is false", () => {
    expect(checkAtsStructuralRisks({ has_tables: false, has_images: false, has_header_footer_content: false })).toHaveLength(0);
  });

  it("flags nothing when risks are unknown (null - no original DOCX)", () => {
    expect(checkAtsStructuralRisks({ has_tables: null, has_images: null, has_header_footer_content: null })).toHaveLength(0);
  });
});
