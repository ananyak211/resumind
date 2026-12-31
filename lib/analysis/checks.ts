import { monthsBetween, monthsSinceEpoch } from "@/lib/analysis/dates";
import type { AtsRisks, IssueCandidate } from "@/lib/analysis/types";
import { extractNumbers } from "@/lib/validator/number";
import { verbTierOf } from "@/lib/validator/lexicon";
import type { Entry, ResumeContent, Section } from "@/lib/types/resume-content";

/** Sections whose bullets are lists (skills, summary one-liners), not achievement statements -
 * several checks below (missing metrics, duties-vs-results) don't apply to them. */
function isNarrativeSection(section: Section): boolean {
  const kind = section.kind.toLowerCase();
  return !kind.includes("skill") && !kind.includes("summary") && !kind.includes("education") && !kind.includes("certification");
}

function allBulletsIn(sections: Section[], filter: (s: Section) => boolean = () => true): { entry: Entry; bullet: { id: string; text: string } }[] {
  return sections
    .filter(filter)
    .flatMap((section) => section.entries.flatMap((entry) => entry.bullets.map((bullet) => ({ entry, bullet }))));
}

/** M3-3 "missing metrics or baselines" / PRD 6 acceptance criterion. */
export function checkMissingMetrics(content: ResumeContent): IssueCandidate[] {
  return allBulletsIn(content.sections, isNarrativeSection)
    .filter(({ bullet }) => extractNumbers(bullet.text).length === 0)
    .map(({ bullet }) => ({
      checkId: "missing_metrics",
      severity: "important",
      title: "Missing a metric or baseline",
      found: bullet.text,
      how_to_fix: "Add a number, percentage, or baseline that shows the scale or result of this work.",
      bullet_id: bullet.id,
    }));
}

const VAGUE_PHRASES = ["various", "several", "numerous", "things", "stuff", "a variety of", "multiple tasks", "etc."];

/** M3-3 "vague outcomes". */
export function checkVagueOutcomes(content: ResumeContent): IssueCandidate[] {
  return allBulletsIn(content.sections, isNarrativeSection)
    .filter(({ bullet }) => VAGUE_PHRASES.some((phrase) => bullet.text.toLowerCase().includes(phrase)))
    .map(({ bullet }) => ({
      checkId: "vague_outcomes",
      severity: "minor",
      title: "Vague outcome",
      found: bullet.text,
      how_to_fix: "Replace the vague phrase with the specific thing you did and its result.",
      bullet_id: bullet.id,
    }));
}

const PASSIVE_RE = /\b(was|were|is|are|been|being)\s+\w+ed\b/i;

/** M3-3 "weak or passive verbs". */
export function checkWeakOrPassiveVerbs(content: ResumeContent): IssueCandidate[] {
  return allBulletsIn(content.sections, isNarrativeSection)
    .filter(({ bullet }) => (verbTierOf(bullet.text) ?? 99) <= 2 || PASSIVE_RE.test(bullet.text))
    .map(({ bullet }) => ({
      checkId: "weak_or_passive_verb",
      severity: "minor",
      title: "Weak or passive verb",
      found: bullet.text,
      how_to_fix: "Start with a strong action verb that shows what you personally did.",
      bullet_id: bullet.id,
    }));
}

const DUTY_RE = /^\s*(responsible for|duties (included|include)|worked on|in charge of|tasked with)/i;

/** M3-3 "duties instead of results". */
export function checkDutiesInsteadOfResults(content: ResumeContent): IssueCandidate[] {
  return allBulletsIn(content.sections, isNarrativeSection)
    .filter(({ bullet }) => DUTY_RE.test(bullet.text))
    .map(({ bullet }) => ({
      checkId: "duties_not_results",
      severity: "important",
      title: "Describes duties, not results",
      found: bullet.text,
      how_to_fix: "Rewrite as what you achieved, not what you were assigned.",
      bullet_id: bullet.id,
    }));
}

function verbTenseOf(text: string): "past" | "present" | null {
  const firstWord = text.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "");
  if (!firstWord) return null;
  if (firstWord.endsWith("ed")) return "past";
  if (firstWord.endsWith("s") && !firstWord.endsWith("ss") && !firstWord.endsWith("us")) return "present";
  return null;
}

/** M3-3 "inconsistent dates or tense" (the tense half - mixed verb tense within one role). */
export function checkTenseConsistency(content: ResumeContent): IssueCandidate[] {
  const issues: IssueCandidate[] = [];
  for (const section of content.sections.filter(isNarrativeSection)) {
    for (const entry of section.entries) {
      const classified = entry.bullets.map((b) => ({ bullet: b, tense: verbTenseOf(b.text) }));
      const past = classified.find((c) => c.tense === "past");
      const present = classified.find((c) => c.tense === "present");
      if (past && present) {
        issues.push({
          checkId: "tense_consistency",
          severity: "minor",
          title: "Inconsistent verb tense within this role",
          found: `"${past.bullet.text}" vs "${present.bullet.text}"`,
          how_to_fix: "Use one tense throughout a role - past tense for a past role, present tense only for your current one.",
          bullet_id: past.bullet.id,
        });
      }
    }
  }
  return issues;
}

/** M3-3 "gaps over 6 months" - between experience entries, sorted by start date. */
export function checkDateGaps(content: ResumeContent, today: Date = new Date()): IssueCandidate[] {
  const issues: IssueCandidate[] = [];
  for (const section of content.sections.filter((s) => s.kind.toLowerCase().includes("experience"))) {
    const entries = section.entries
      .map((entry) => ({ entry, startMonths: monthsSinceEpoch(entry.start, today) }))
      .filter((e): e is { entry: Entry; startMonths: number } => e.startMonths !== null)
      .sort((a, b) => a.startMonths - b.startMonths);

    for (let i = 0; i < entries.length - 1; i++) {
      const current = entries[i].entry;
      const next = entries[i + 1].entry;
      const endMonths = monthsSinceEpoch(current.end, today);
      const nextStartMonths = entries[i + 1].startMonths;
      if (endMonths === null) continue;
      if (nextStartMonths - endMonths > 6) {
        issues.push({
          checkId: "date_gap",
          severity: "important",
          title: "Gap of over 6 months between roles",
          found: `${current.title || current.org} ended ${current.end}; ${next.title || next.org} started ${next.start}`,
          how_to_fix: "Account for the gap, or adjust the dates if they're not quite right.",
          bullet_id: null,
        });
      }
    }
  }
  return issues;
}

const DURATION_CLAIM_RE = /(\d+(?:\.\d+)?)\+?\s*years?/i;

/** M3-3 "duration claims that don't match dates". */
export function checkDurationMismatch(content: ResumeContent, today: Date = new Date()): IssueCandidate[] {
  const issues: IssueCandidate[] = [];
  for (const section of content.sections.filter(isNarrativeSection)) {
    for (const entry of section.entries) {
      const months = monthsBetween(entry.start, entry.end, today);
      if (months === null) continue;
      const actualYears = months / 12;
      for (const bullet of entry.bullets) {
        const match = bullet.text.match(DURATION_CLAIM_RE);
        if (!match) continue;
        const claimedYears = Number(match[1]);
        if (claimedYears > actualYears + 0.5) {
          issues.push({
            checkId: "duration_mismatch",
            severity: "important",
            title: "Duration claim doesn't match this role's dates",
            found: bullet.text,
            how_to_fix: "Match the stated duration to the role's actual dates, or correct the dates.",
            bullet_id: bullet.id,
          });
        }
      }
    }
  }
  return issues;
}

/** M3-3 "missing contact essentials (email, phone, LinkedIn)". */
export function checkContactEssentials(content: ResumeContent): IssueCandidate[] {
  const issues: IssueCandidate[] = [];
  const { contact } = content;
  if (!contact.email) {
    issues.push({ checkId: "missing_email", severity: "critical", title: "Missing email address", found: null, how_to_fix: "Add an email address employers can reach you at.", bullet_id: null });
  }
  if (!contact.phone) {
    issues.push({ checkId: "missing_phone", severity: "important", title: "Missing phone number", found: null, how_to_fix: "Add a phone number.", bullet_id: null });
  }
  if (!contact.links.some((link) => link.toLowerCase().includes("linkedin.com"))) {
    issues.push({ checkId: "missing_linkedin", severity: "minor", title: "No LinkedIn link", found: null, how_to_fix: "Add a link to your LinkedIn profile.", bullet_id: null });
  }
  return issues;
}

const CHARS_PER_PAGE = 3000; // rough heuristic - see this check's own comment

/** M3-3 "length over 2 pages for under 10 years' experience". There's no actual page count in
 * the content JSON (that's only known at export time) - this estimates from character count,
 * which is approximate but good enough to flag an obviously long resume for a junior profile. */
export function checkLengthForExperience(content: ResumeContent, today: Date = new Date()): IssueCandidate[] {
  const experienceEntries = content.sections.filter((s) => s.kind.toLowerCase().includes("experience")).flatMap((s) => s.entries);
  const starts = experienceEntries.map((e) => monthsSinceEpoch(e.start, today)).filter((m): m is number => m !== null);
  if (starts.length === 0) return [];

  const earliestStart = Math.min(...starts);
  const latestEnd = Math.max(
    ...experienceEntries.map((e) => monthsSinceEpoch(e.end, today)).filter((m): m is number => m !== null),
    earliestStart,
  );
  const totalYears = (latestEnd - earliestStart) / 12;
  if (totalYears >= 10) return [];

  const charCount = content.sections.reduce(
    (total, section) =>
      total + section.heading.length + section.entries.reduce((entryTotal, entry) => entryTotal + entry.bullets.reduce((t, b) => t + b.text.length, 0), 0),
    0,
  );
  const estimatedPages = charCount / CHARS_PER_PAGE;
  if (estimatedPages <= 2) return [];

  return [
    {
      checkId: "length_for_experience",
      severity: "important",
      title: "May run over two pages for your experience level",
      found: null,
      how_to_fix: "Trim older or less relevant bullets to fit two pages.",
      bullet_id: null,
    },
  ];
}

const COMMON_HEADINGS = [
  "experience", "work experience", "professional experience", "employment",
  "education", "skills", "summary", "objective", "projects",
  "certifications", "awards", "publications", "volunteer", "languages", "interests",
];

/** M3-3 "unusual section names" (an ATS risk: an unusual heading can fail to parse). */
export function checkUnusualSectionNames(content: ResumeContent): IssueCandidate[] {
  return content.sections
    .filter((section) => !COMMON_HEADINGS.some((h) => section.heading.toLowerCase().trim().includes(h)))
    .map((section) => ({
      checkId: "unusual_section_name",
      severity: "minor",
      title: "Unusual section name may confuse ATS parsing",
      found: section.heading,
      how_to_fix: "Use a conventional heading (e.g. \"Experience\", \"Education\", \"Skills\").",
      bullet_id: null,
    }));
}

/** M3-3 ATS risks that only the original DOCX can show (tables, images, header/footer
 * content) - `risks` fields are null for a PDF-sourced/template-mode master, where there's no
 * original DOCX to have scanned. */
export function checkAtsStructuralRisks(risks: AtsRisks): IssueCandidate[] {
  const issues: IssueCandidate[] = [];
  if (risks.has_tables) {
    issues.push({ checkId: "ats_tables", severity: "important", title: "Uses tables, which many ATS systems misread", found: null, how_to_fix: "Replace tables with plain paragraphs and bullet lists.", bullet_id: null });
  }
  if (risks.has_images) {
    issues.push({ checkId: "ats_images", severity: "important", title: "Includes images that ATS systems can't read", found: null, how_to_fix: "Remove images; put any information they carry into text.", bullet_id: null });
  }
  if (risks.has_header_footer_content) {
    issues.push({ checkId: "ats_header_footer", severity: "important", title: "Keeps content in a header or footer many ATS systems skip", found: null, how_to_fix: "Move any contact details or content out of the header/footer into the body.", bullet_id: null });
  }
  return issues;
}

/** Runs every M3-3 check and returns every issue found, in no particular priority order -
 * the caller (the analysis Inngest job) is what assigns points and persists rows. */
export function runAllChecks(content: ResumeContent, atsRisks: AtsRisks, today: Date = new Date()): IssueCandidate[] {
  return [
    ...checkMissingMetrics(content),
    ...checkVagueOutcomes(content),
    ...checkWeakOrPassiveVerbs(content),
    ...checkDutiesInsteadOfResults(content),
    ...checkTenseConsistency(content),
    ...checkDateGaps(content, today),
    ...checkDurationMismatch(content, today),
    ...checkContactEssentials(content),
    ...checkLengthForExperience(content, today),
    ...checkUnusualSectionNames(content),
    ...checkAtsStructuralRisks(atsRisks),
  ];
}
