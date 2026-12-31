import type { ResumeContent } from "@/lib/types/resume-content";
import type { Suggestion } from "@/lib/types/tailoring";

interface Props {
  content: ResumeContent;
  suggestions: Suggestion[];
}

/** PRD 7.6 right panel: "live preview... accepted changes highlighted green" - every accepted
 * or edited bullet renders its final text with a highlight; everything else is the base text
 * unchanged. */
export function TailoredPreview({ content, suggestions }: Props) {
  const finalTextFor = (bulletId: string, fallback: string): { text: string; changed: boolean } => {
    const suggestion = suggestions.find((s) => s.bullet_id === bulletId && (s.status === "accepted" || s.status === "edited"));
    if (!suggestion) return { text: fallback, changed: false };
    const text = suggestion.status === "edited" ? (suggestion.user_text ?? suggestion.proposed_text ?? fallback) : (suggestion.proposed_text ?? fallback);
    return { text, changed: true };
  };

  return (
    <div className="paper flex flex-col gap-3 rounded-[10px] border border-border p-5 text-sm shadow-sm">
      {content.contact.name && <p className="font-semibold">{content.contact.name}</p>}

      {content.sections
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((section) => (
          <div key={section.id} className="flex flex-col gap-1">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{section.heading}</h4>
            {section.entries.map((entry) => (
              <div key={entry.id} className="flex flex-col gap-0.5">
                {(entry.title || entry.org) && (
                  <p className="font-medium">{[entry.title, entry.org, entry.location].filter(Boolean).join(", ")}</p>
                )}
                <ul className="list-disc pl-5">
                  {entry.bullets.map((bullet) => {
                    const { text, changed } = finalTextFor(bullet.id, bullet.text);
                    return (
                      <li key={bullet.id} className={changed ? "rounded-sm bg-diff-insert" : undefined}>
                        {text}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}
