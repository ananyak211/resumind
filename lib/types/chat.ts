import { z } from "zod";

import { chatRoleSchema } from "@/lib/types/enums";

// chat_messages (PRD 16.3, Module 5) - supabase/migrations/0016_chat_messages.sql

export const chatMessageSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  context_type: z.string(), // e.g. "resume", "tailor_session" - not a foreign key (see migration)
  context_id: z.uuid().nullable(),
  role: chatRoleSchema,
  content: z.string(),
  created_at: z.iso.datetime({ offset: true }),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

/** POST /api/assistant (PRD 16.5, M5-1). */
export const chatMessageCreateSchema = z.object({
  context_type: z.string().min(1),
  context_id: z.uuid().optional(),
  content: z.string().min(1).max(4000),
});
export type ChatMessageCreate = z.infer<typeof chatMessageCreateSchema>;
