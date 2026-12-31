"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { getChat, saveStatement, sendChatMessage } from "@/lib/api";
import { messageFor } from "@/lib/errors";
import { type ChatSession, MAX_CHAT_MESSAGE_CHARACTERS } from "@/lib/types";

import styles from "./ExperienceChatScreen.module.css";

interface Props {
  resumeId: string;
  jobId: string;
}

const PROMPT_SUGGESTIONS = [
  "Tell me about a project I worked on",
  "Describe my leadership experience",
  "Help me quantify my achievements",
];

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h10" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

export function ExperienceChatScreen({ resumeId, jobId }: Props) {
  const [session, setSession] = useState<ChatSession | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [drafted, setDrafted] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    getChat(resumeId, jobId)
      .then((loaded) => !cancelled && setSession(loaded))
      .catch((err) => !cancelled && setLoadError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, [resumeId, jobId]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [session?.messages.length, busy]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return setError("Type a message before sending.");
    if (trimmed.length > MAX_CHAT_MESSAGE_CHARACTERS) {
      return setError(`Keep messages under ${MAX_CHAT_MESSAGE_CHARACTERS.toLocaleString("en")} characters.`);
    }
    setError(null);
    setBusy(true);
    setStatus("Thinking…");
    try {
      const updated = await sendChatMessage(resumeId, jobId, trimmed);
      setSession(updated);
      setText("");
      setStatus("");
    } catch (err) {
      setStatus("");
      setError(messageFor(err));
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function fillSuggestion(prompt: string) {
    setText(prompt);
    setError(null);
    inputRef.current?.focus();
  }

  function draftTextFor(requirementId: string, original: string): string {
    return drafted[requirementId] ?? original;
  }

  async function copyDraft(requirementId: string, draftText: string) {
    try {
      await navigator.clipboard?.writeText(draftTextFor(requirementId, draftText));
      setCopiedId(requirementId);
      setTimeout(() => setCopiedId((current) => (current === requirementId ? null : current)), 1800);
    } catch {
      // Clipboard access can be unavailable (older browsers, denied permission); not a failure worth surfacing.
    }
  }

  async function applyDraft(requirementId: string, draftText: string) {
    setBusy(true);
    setError(null);
    try {
      await saveStatement(resumeId, jobId, requirementId, draftTextFor(requirementId, draftText));
      setSavedIds((current) => new Set(current).add(requirementId));
      setEditingId((current) => (current === requirementId ? null : current));
      setStatus("Added to your resume.");
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <p role="alert" className={styles.error}>
        {loadError} <Link href={`/resumes/${resumeId}/jobs/${jobId}`}>Back to requirements</Link>
      </p>
    );
  }
  if (!session) return <p aria-live="polite">Loading the chat…</p>;

  const drafts = Object.values(session.drafts);

  return (
    <div className={styles.layout}>
      <section className={styles.chatCard} aria-label="Chat with the assistant">
        <div className={styles.chatHeader}>
          <span className={styles.chatHeaderDot} aria-hidden="true" />
          <h2 className={styles.chatHeaderTitle}>Resume assistant</h2>
        </div>

        <ul className={styles.messages}>
          {session.messages.length === 0 && (
            <li className={styles.hint}>
              Tell the assistant about your real experience. It only drafts a statement for something you actually
              describe here — it never invents experience for you.
            </li>
          )}
          {session.messages.map((message, index) => (
            <li key={index} className={message.role === "user" ? styles.userBubble : styles.assistantBubble}>
              {message.text}
            </li>
          ))}
          {busy && status === "Thinking…" && (
            <li className={styles.typingBubble} aria-hidden="true">
              <span className={styles.typingDot} />
              <span className={styles.typingDot} />
              <span className={styles.typingDot} />
            </li>
          )}
          <div ref={endRef} />
        </ul>

        <div className={styles.suggestions}>
          {PROMPT_SUGGESTIONS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className={styles.suggestionChip}
              disabled={busy}
              onClick={() => fillSuggestion(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>

        <form className={styles.form} onSubmit={send}>
          <label htmlFor="chat-message" className={styles.srOnly}>
            Message
          </label>
          <div className={styles.inputBar}>
            <textarea
              ref={inputRef}
              id="chat-message"
              rows={1}
              placeholder="Tell me about a project, responsibility or experience…"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              disabled={busy}
              aria-invalid={error ? true : undefined}
              className={styles.input}
            />
            <button type="submit" className={styles.sendButton} disabled={busy} aria-label="Send">
              <SendIcon />
            </button>
          </div>
        </form>
        <p role="status" aria-live="polite" className={styles.status}>
          {status}
        </p>
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
      </section>

      <aside className={styles.draftColumn} aria-label="Drafted statements">
        <div className={styles.draftHeaderRow}>
          <h2 className={styles.draftHeading}>Drafts ready to use</h2>
          {drafts.length > 0 && <span className={styles.draftCount}>{drafts.length}</span>}
        </div>
        {drafts.length === 0 ? (
          <div className={styles.emptyState}>
            <p className={styles.muted}>Nothing yet — talk through a requirement and a draft will show up here.</p>
          </div>
        ) : (
          <ul className={styles.draftList}>
            {drafts.map((draft) => {
              const isEditing = editingId === draft.requirement_id;
              const currentText = draftTextFor(draft.requirement_id, draft.text);
              const isSaved = savedIds.has(draft.requirement_id);
              return (
                <li key={draft.requirement_id} className={styles.draftCard}>
                  <p className={styles.draftRequirement}>{draft.requirement_text}</p>
                  {isEditing ? (
                    <textarea
                      className={styles.draftEditInput}
                      rows={3}
                      value={currentText}
                      onChange={(e) =>
                        setDrafted((current) => ({ ...current, [draft.requirement_id]: e.target.value }))
                      }
                      aria-label={`Edit draft for ${draft.requirement_text}`}
                    />
                  ) : (
                    <p className={styles.draftText}>{currentText}</p>
                  )}
                  <div className={styles.draftActions}>
                    <button
                      type="button"
                      className={styles.draftIconButton}
                      onClick={() => copyDraft(draft.requirement_id, draft.text)}
                    >
                      <CopyIcon />
                      {copiedId === draft.requirement_id ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      className={styles.draftIconButton}
                      onClick={() =>
                        setEditingId((current) => (current === draft.requirement_id ? null : draft.requirement_id))
                      }
                    >
                      <EditIcon />
                      {isEditing ? "Done" : "Edit"}
                    </button>
                    <button
                      type="button"
                      className={isSaved ? styles.draftAddButtonSaved : styles.draftAddButton}
                      disabled={busy}
                      onClick={() => applyDraft(draft.requirement_id, draft.text)}
                    >
                      {isSaved ? "Added ✓" : "Add to resume"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </div>
  );
}
