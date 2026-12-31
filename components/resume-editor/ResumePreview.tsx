import type { ResumeContent } from "@/lib/types/resume-content";

interface Props {
  content: ResumeContent;
}

/** M2-2: live preview beside the form. Read-only rendering of the current (unsaved) content
 * state - not what's on disk, what's in the editor right now. */
export function ResumePreview({ content }: Props) {
  return (
    <div className="paper flex flex-col gap-3 rounded-[10px] border border-border p-5 text-sm shadow-sm">
      {content.contact.name && <p className="font-semibold">{content.contact.name}</p>}
      <p className="text-muted-foreground">
        {[content.contact.email, content.contact.phone, content.contact.location, ...content.contact.links]
          .filter(Boolean)
          .join(" · ")}
      </p>

      {content.sections
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((section) => (
          <div key={section.id} className="flex flex-col gap-1">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{section.heading}</h4>
            {section.entries.map((entry) => (
              <div key={entry.id} className="flex flex-col gap-0.5">
                {(entry.title || entry.org) && (
                  <p className="font-medium">
                    {[entry.title, entry.org, entry.location].filter(Boolean).join(", ")}
                    {(entry.start || entry.end) && (
                      <span className="text-muted-foreground"> — {[entry.start, entry.end].filter(Boolean).join(" – ")}</span>
                    )}
                  </p>
                )}
                <ul className="list-disc pl-5">
                  {entry.bullets.map((bullet) => (
                    <li key={bullet.id}>{bullet.text}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}
