"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { PracticeMode } from "@/components/interview-prep/PracticeMode";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, generateInterviewPrep, getApplication, getInterviewPrep } from "@/lib/api-client";
import type { Interview, PrepSet } from "@/lib/types";

/** PRD 13: question groups, STAR talking points, gap prep, "defend your resume", practice
 * mode, questions to ask - generated and saved per round (M10-7). */
export function InterviewPrepPage({ applicationId }: { applicationId: string }) {
  const [application, setApplication] = useState<Awaited<ReturnType<typeof getApplication>> | null>(null);
  const [selectedInterviewId, setSelectedInterviewId] = useState<string | null>(null);
  const [prepSet, setPrepSet] = useState<PrepSet | null>(null);
  const [loadingPrep, setLoadingPrep] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getApplication(applicationId)
      .then((data) => {
        setApplication(data);
        if (data.interviews.length > 0) setSelectedInterviewId(data.interviews[0].id);
      })
      .catch((err) => setError(err instanceof ApiClientError ? err.message : "Could not load this application."));
  }, [applicationId]);

  useEffect(() => {
    if (!selectedInterviewId) return;
    setLoadingPrep(true);
    getInterviewPrep(selectedInterviewId)
      .then(({ prep_set }) => setPrepSet(prep_set))
      .catch(() => setPrepSet(null))
      .finally(() => setLoadingPrep(false));
  }, [selectedInterviewId]);

  async function generate() {
    if (!selectedInterviewId) return;
    setGenerating(true);
    setError(null);
    try {
      const { prep_set } = await generateInterviewPrep(selectedInterviewId);
      setPrepSet(prep_set);
      toast.success("Prep generated");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not generate prep for this round.";
      setError(message);
      toast.error(message);
    } finally {
      setGenerating(false);
    }
  }

  if (error && !application) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }
  if (!application) return <Skeleton className="h-64 w-full" />;

  const content = prepSet?.questions ?? null;

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">{application.job?.title ?? "Interview prep"}</h2>

      {application.interviews.length === 0 ? (
        <p className="text-sm text-muted-foreground">Add an interview round on this application&apos;s tracker card first.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {application.interviews.map((interview: Interview) => (
            <Button
              key={interview.id}
              type="button"
              size="sm"
              variant={interview.id === selectedInterviewId ? "default" : "outline"}
              onClick={() => setSelectedInterviewId(interview.id)}
            >
              {interview.round ?? "Round"}
            </Button>
          ))}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {selectedInterviewId && (
        <Button type="button" disabled={generating} onClick={generate} className="self-start">
          {generating ? "Preparing…" : content ? "Regenerate" : "Generate prep"}
        </Button>
      )}

      {loadingPrep && <Skeleton className="h-40 w-full" />}

      {content && (
        <div className="flex flex-col gap-6">
          <section>
            <h3 className="mb-2 text-sm font-semibold">Questions</h3>
            <div className="flex flex-col gap-3">
              {content.questions.map((q, i) => (
                <div key={i} className="rounded-lg border border-border p-3">
                  <Badge variant="outline" className="mb-1 capitalize">
                    {q.type.replace("_", " ")}
                  </Badge>
                  <p className="font-medium">{q.question}</p>
                  <ul className="mt-1 list-disc pl-5 text-sm text-muted-foreground">
                    {q.talking_points.map((tp, j) => (
                      <li key={j}>{tp.text}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          {content.gap_prep.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Gap prep</h3>
              <div className="flex flex-col gap-2">
                {content.gap_prep.map((g, i) => (
                  <div key={i} className="rounded-lg border border-border p-3 text-sm">
                    <p className="font-medium">{g.requirement}</p>
                    <p className="text-muted-foreground">{g.how_to_discuss}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {content.defend_your_resume.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Defend your resume</h3>
              <div className="flex flex-col gap-2">
                {content.defend_your_resume.map((d, i) => (
                  <div key={i} className="rounded-lg border border-border p-3 text-sm">
                    <p className="italic text-muted-foreground">&ldquo;{d.bullet_text}&rdquo;</p>
                    <ul className="mt-1 list-disc pl-5">
                      {d.follow_up_questions.map((q, j) => (
                        <li key={j}>{q}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}

          {content.questions_to_ask.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Questions to ask</h3>
              <ul className="list-disc pl-5 text-sm">
                {content.questions_to_ask.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3 className="mb-2 text-sm font-semibold">Practice mode</h3>
            <PracticeMode questions={content.questions.map((q) => q.question)} />
          </section>
        </div>
      )}
    </div>
  );
}
