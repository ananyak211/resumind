import { Badge } from "@/components/ui/badge";
import type { JobRequirement } from "@/lib/types";
import type { RequirementMatch } from "@/lib/types/matching";

interface Props {
  requirements: JobRequirement[];
  matches: RequirementMatch[];
}

const STATUS_LABEL: Record<RequirementMatch["status"], string> = { met: "Met", partial: "Partial", missing: "Missing" };
const STATUS_CLASS: Record<RequirementMatch["status"], string> = {
  met: "border-success text-success",
  partial: "border-warning text-warning",
  missing: "border-danger text-danger",
};

/** PRD 7.6 left panel, Requirements tab: Met / Partial / Missing with evidence (M4-6). */
export function RequirementsList({ requirements, matches }: Props) {
  const matchFor = (id: string) => matches.find((m) => m.requirement_id === id);

  return (
    <ul className="flex flex-col gap-2">
      {requirements.map((requirement) => {
        const match = matchFor(requirement.id);
        return (
          <li key={requirement.id} className="flex flex-col gap-1 rounded-md border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">{requirement.text}</p>
              {match && (
                <Badge variant="outline" className={STATUS_CLASS[match.status]}>
                  {STATUS_LABEL[match.status]}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground capitalize">{requirement.importance}</p>
            {match && match.evidence_bullet_ids.length > 0 && (
              <p className="text-xs text-muted-foreground">Evidence: {match.evidence_bullet_ids.length} bullet(s)</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
