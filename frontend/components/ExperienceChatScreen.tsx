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

export function ExperienceChatScreen({ resumeId, jobId }: Props) {
  const [session, setSession] = useState<ChatSession | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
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
  }, [session?.messages.length]);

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

  async function applyDraft(requirementId: string, draftText: string) {
    setBusy(true);
    setError(null);
    try {
      await saveStatement(resumeId, jobId, requirementId, draftText);
      setSavedIds((current) => new Set(current).add(requirementId));
      setStatus("Saved as your statement for that requirement.");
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
      <section className={styles.chatColumn} aria-label="Chat with the assistant">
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
          <div ref={endRef} />
        </ul>

        <form className={styles.form} onSubmit={send}>
          <label htmlFor="chat-message" className={styles.srOnly}>
            Message
          </label>
          <textarea
            ref={inputRef}
            id="chat-message"
            rows={2}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            disabled={busy}
            aria-invalid={error ? true : undefined}
            className={styles.input}
          />
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? "Sending…" : "Send"}
          </button>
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
        <h2 className={styles.draftHeading}>Drafts ready to use</h2>
        {drafts.length === 0 ? (
          <p className={styles.muted}>Nothing yet — talk through a requirement and a draft will show up here.</p>
        ) : (
          <ul className={styles.draftList}>
            {drafts.map((draft) => (
              <li key={draft.requirement_id} className={styles.draftCard}>
                <p className={styles.draftRequirement}>{draft.requirement_text}</p>
                <p className={styles.draftText}>{draft.text}</p>
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => applyDraft(draft.requirement_id, draft.text)}
                >
                  {savedIds.has(draft.requirement_id) ? "Saved ✓" : "Use this as my statement"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
