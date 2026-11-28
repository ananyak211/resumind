// Mirrors backend/app/schemas/resume.py and app/schemas/api.py.

export type SectionType = "summary" | "experience" | "education" | "skills" | "projects" | "other";

export type BlockKind = "section_heading" | "role_heading" | "bullet" | "text";

export interface Block {
  id: string;
  kind: BlockKind;
  text: string;
}

export interface Role {
  id: string;
  header: Block[];
  bullets: Block[];
}

export interface Section {
  id: string;
  type: SectionType;
  heading: Block | null;
  detected_by: "style" | "text" | "none";
  confidence: number;
  needs_review: boolean;
  review_reasons: string[];
  roles: Role[];
  blocks: Block[];
}

export interface ResumeTree {
  sections: Section[];
  warnings: string[];
}

export interface Resume {
  id: string;
  filename: string;
  tree: ResumeTree;
}

export interface SectionCorrection {
  type?: SectionType;
  confirmed?: boolean;
}

export interface ProfileUpdate {
  sections?: Record<string, SectionCorrection>;
  moves?: Record<string, string>; // content line id -> section id
}

export const SECTION_TYPES: { value: SectionType; label: string }[] = [
  { value: "summary", label: "Summary" },
  { value: "experience", label: "Experience" },
  { value: "education", label: "Education" },
  { value: "skills", label: "Skills" },
  { value: "projects", label: "Projects" },
  { value: "other", label: "Other" },
];

export const MIN_JD_CHARACTERS = 100;
export const MAX_JD_CHARACTERS = 15_000;
export const MAX_REQUIREMENT_CHARACTERS = 200;
export const MAX_STATEMENT_CHARACTERS = 500;
export const MAX_COMPANY_CHARACTERS = 200;

export type RequirementCategory = "required" | "preferred" | "responsibility" | "tool" | "added";
export type EvidenceStatus = "matched" | "rephrasable" | "not_supported" | "unchecked";

export interface Requirement {
  id: string;
  text: string;
  category: RequirementCategory;
  source: "jd" | "user";
}

export interface UserStatement {
  text: string;
  author: "user";
}

export interface EvidenceItem {
  requirement: Requirement;
  status: EvidenceStatus;
  reason: string | null;
  supporting: { bullet_id: string; text: string }[];
  statement: UserStatement | null;
}

export interface EvidenceView {
  resume_id: string;
  job_id: string;
  mapped: boolean;
  items: EvidenceItem[];
}

export const MAX_CHAT_MESSAGE_CHARACTERS = 2000;

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

export interface ChatDraft {
  requirement_id: string;
  requirement_text: string;
  text: string;
}

export interface ChatSession {
  messages: ChatMessage[];
  drafts: Record<string, ChatDraft>;
}

export type FitBand = "Strong" | "Good" | "Explore";

export interface TitleRecommendation {
  title: string;
  band: FitBand;
  stretch: boolean; // an adjacent/stretch role, not a close match to current experience
  supporting: { bullet_id: string; text: string }[]; // always >= 2 real resume lines
  gaps: string[];
}

export interface TitleRecommendations {
  resume_id: string;
  titles: TitleRecommendation[];
}

export interface Job {
  id: string;
  company: string;
  ready: boolean;
  role_title: string | null;
  requirements: Requirement[] | null;
}

export interface TaskAccepted {
  task_id: string;
  status: string;
  status_url: string;
}

export interface Task<T = unknown> {
  id: string;
  kind: string;
  status: "pending" | "running" | "succeeded" | "failed";
  result: T | null;
  error: { code: string; message: string } | null;
}

export interface Suggestion {
  bullet_id: string;
  original: string;
  suggested: string;
  reason: string;
  supporting_requirement: string;
}

export interface SuggestionsResult {
  suggestions: Suggestion[];
  not_supported: { id: string; text: string }[];
  discarded: number;
  already_fits: number;
  fits_well: boolean;
}

export type Authorship = "ai" | "user";

export interface VersionCreate {
  resume_id: string;
  job_id: string;
  changes: Record<string, string>;
  authorship?: Record<string, Authorship>;
}

export type ApplicationStatus = "none" | "submitted";

export interface VersionResponse {
  id: string;
  resume_id: string;
  job_id: string;
  change_set: Record<string, string>;
  authorship: Record<string, Authorship>;
  export_warnings: { block_id: string; applied: boolean; message: string }[];
  application_status: ApplicationStatus;
  locked: boolean;
  download_url: string;
  created_at: string;
}

export interface ResumeSummary {
  id: string;
  filename: string;
  created_at: string;
}

export interface LibraryVersion {
  id: string;
  resume_id: string;
  resume_filename: string;
  job_id: string;
  company: string;
  role_title: string | null;
  accepted_changes: number;
  application_status: ApplicationStatus;
  locked: boolean;
  download_url: string;
  created_at: string;
}
