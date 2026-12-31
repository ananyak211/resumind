"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, practiceInterviewAnswer } from "@/lib/api-client";
import type { PracticeFeedbackOutput } from "@/lib/types";

/** M10-5: types (not recorded - no audio capture here) an answer, gets feedback on STAR
 * structure, specificity and length. No score anywhere in the response - "no score inflation"
 * is enforced structurally by prompts/practice-feedback@v1.md never producing one. */
export function PracticeMode({ questions }: { questions: string[] }) {
  const [question, setQuestion] = useState(questions[0] ?? "");
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<PracticeFeedbackOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const { feedback } = await practiceInterviewAnswer(question, answer);
      setFeedback(feedback);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not get feedback on that answer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <select
        aria-label="Question to practice"
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        className="h-9 rounded-md border border-input bg-background px-2 text-sm"
      >
        {questions.map((q) => (
          <option key={q} value={q}>
            {q}
          </option>
        ))}
      </select>
      <Textarea aria-label="Your answer" rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type your answer…" />
      <Button type="button" size="sm" className="self-start" disabled={busy || !answer.trim()} onClick={submit}>
        {busy ? "Reviewing…" : "Get feedback"}
      </Button>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {feedback && (
        <div className="flex flex-col gap-1 rounded-md bg-muted/50 p-2 text-sm">
          <p>
            <span className="font-medium">Structure:</span> {feedback.structure_feedback}
          </p>
          <p>
            <span className="font-medium">Specificity:</span> {feedback.specificity_feedback}
          </p>
          <p>
            <span className="font-medium">Length:</span> {feedback.length_feedback}
          </p>
        </div>
      )}
    </div>
  );
}
