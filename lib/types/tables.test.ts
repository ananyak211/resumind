import { describe, expect, it } from "vitest";

import {
  analysisIssueSchema,
  applicationEventSchema,
  applicationSchema,
  chatMessageSchema,
  clarificationSchema,
  coverLetterSchema,
  factSchema,
  interviewSchema,
  jobRequirementSchema,
  jobSchema,
  prepSetSchema,
  profileSchema,
  resumeSchema,
  resumeVersionSchema,
  suggestionSchema,
  tailorSessionSchema,
  usageEventSchema,
} from "@/lib/types";

const UUID = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-12-15T12:00:00.000Z";

describe("table schemas parse a realistic row for every table in PRD 16.3", () => {
  it("profiles", () => {
    expect(() =>
      profileSchema.parse({
        id: UUID,
        full_name: "Priya Shah",
        target_roles: ["Associate Product Manager"],
        locations: ["Bengaluru"],
        experience_level: "mid",
        default_export_format: "docx",
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("resumes", () => {
    expect(() =>
      resumeSchema.parse({
        id: UUID,
        user_id: UUID,
        title: "Priya's resume",
        source_format: "docx",
        mode: "native",
        original_path: `${UUID}/original.docx`,
        current_master_version_id: UUID,
        parse_status: "ready",
        parse_error: null,
        last_analyzed_at: null,
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("resume_versions, including nested resume content", () => {
    expect(() =>
      resumeVersionSchema.parse({
        id: UUID,
        resume_id: UUID,
        kind: "tailored",
        parent_version_id: UUID,
        job_id: UUID,
        session_id: UUID,
        label: "PayNest – APM – 2026-12-15",
        content: { contact: { name: "", email: "", phone: "", location: "", links: [] }, sections: [] },
        docx_path: `${UUID}/version.docx`,
        pdf_path: `${UUID}/version.pdf`,
        coverage_before: 62.5,
        coverage_after: 81.25,
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("facts", () => {
    expect(() =>
      factSchema.parse({
        id: UUID,
        resume_id: UUID,
        bullet_id: "b_1",
        type: "metric",
        value: "14",
        unit: "A/B tests",
        verb_tier: 3,
        source: "parsed",
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("analysis_issues", () => {
    expect(() =>
      analysisIssueSchema.parse({
        id: UUID,
        resume_id: UUID,
        version_id: UUID,
        severity: "important",
        points: 4,
        title: "Missing a metric",
        found: "Built reporting tools.",
        how_to_fix: "Add a number: how many reports, how often used?",
        bullet_id: "b_2",
        status: "active",
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("jobs", () => {
    expect(() =>
      jobSchema.parse({
        id: UUID,
        user_id: UUID,
        title: "Associate Product Manager",
        company: "PayNest",
        location: "Bengaluru",
        seniority: "associate",
        raw_text: "We are hiring...",
        parsed: { must_have: ["SQL"] },
        url: "https://paynest.example/careers/123",
        source: "manual",
        external_id: null,
        posted_at: null,
        dismissed: false,
        fit_report: null,
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("job_requirements, including a 1536-dim embedding", () => {
    expect(() =>
      jobRequirementSchema.parse({
        id: UUID,
        job_id: UUID,
        text: "Strong SQL",
        kind: "skill",
        importance: "must",
        keywords: ["SQL", "Metabase"],
        embedding: Array.from({ length: 1536 }, () => 0),
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("tailor_sessions", () => {
    expect(() =>
      tailorSessionSchema.parse({
        id: UUID,
        user_id: UUID,
        base_version_id: UUID,
        job_id: UUID,
        output_version_id: null,
        status: "matching",
        match_report: { coverage: 0.625 },
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("suggestions", () => {
    expect(() =>
      suggestionSchema.parse({
        id: UUID,
        session_id: UUID,
        bullet_id: "b_1",
        requirement_ids: ["req_1"],
        original_text: "Ran A/B tests.",
        proposed_text: "Ran 14 A/B tests on onboarding screens.",
        user_text: null,
        cited_fact_ids: ["fact_1"],
        reason: "Names the required skill directly.",
        validation: { status: "pass" },
        status: "pending",
        decided_at: null,
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("clarifications", () => {
    expect(() =>
      clarificationSchema.parse({
        id: UUID,
        session_id: UUID,
        requirement_id: "req_2",
        question: "At PayNest, did you write user stories?",
        answer: null,
        status: "pending",
        created_fact_id: null,
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("cover_letters", () => {
    expect(() =>
      coverLetterSchema.parse({
        id: UUID,
        user_id: UUID,
        job_id: UUID,
        version_id: UUID,
        tone: "professional",
        length: "standard",
        content: "Dear hiring manager,",
        docx_path: null,
        pdf_path: null,
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("applications", () => {
    expect(() =>
      applicationSchema.parse({
        id: UUID,
        user_id: UUID,
        job_id: UUID,
        version_id: UUID,
        cover_letter_id: null,
        status: "applied",
        applied_on: "2026-12-15",
        source: "manual",
        contacts: [{ name: "Jordan", email: "jordan@paynest.example" }],
        notes: null,
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("application_events", () => {
    expect(() =>
      applicationEventSchema.parse({
        id: UUID,
        application_id: UUID,
        from_status: "saved",
        to_status: "applied",
        at: NOW,
      }),
    ).not.toThrow();
  });

  it("interviews", () => {
    expect(() =>
      interviewSchema.parse({
        id: UUID,
        application_id: UUID,
        round: "Phone screen",
        scheduled_at: NOW,
        interviewer: "Jordan",
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("prep_sets", () => {
    expect(() =>
      prepSetSchema.parse({
        id: UUID,
        interview_id: UUID,
        questions: {
          questions: [
            {
              type: "behavioural",
              question: "Tell me about a time you used data to make a decision.",
              talking_points: [{ text: "Ran 14 A/B tests...", fact_id: UUID }],
            },
          ],
          gap_prep: [{ requirement: "Kubernetes", status: "missing", how_to_discuss: "Mention adjacent container experience." }],
          defend_your_resume: [{ bullet_id: "b_1", bullet_text: "Ran 14 A/B tests", follow_up_questions: ["How did you measure significance?"] }],
          questions_to_ask: ["What does success look like in the first 90 days?"],
        },
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("chat_messages", () => {
    expect(() =>
      chatMessageSchema.parse({
        id: UUID,
        user_id: UUID,
        context_type: "resume",
        context_id: UUID,
        role: "user",
        content: "Make it one page",
        created_at: NOW,
      }),
    ).not.toThrow();
  });

  it("usage_events", () => {
    expect(() =>
      usageEventSchema.parse({
        id: UUID,
        user_id: UUID,
        action: "rewrite",
        tokens_in: 512,
        tokens_out: 128,
        cost_inr: 0.42,
        prompt_version: "rewrite@v1",
        latency_ms: 850,
        at: NOW,
      }),
    ).not.toThrow();
  });
});
