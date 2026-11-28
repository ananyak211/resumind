import { sectionTitle } from "@/lib/outline";
import type { Authorship, Block, ResumeTree } from "@/lib/types";

import styles from "./ResumePreview.module.css";

/** A read-only view of the whole resume with accepted/edited changes applied in place. */
export function ResumePreview({ tree, changedBy }: { tree: ResumeTree; changedBy: Record<string, Authorship> }) {
  return (
    <div className={styles.preview}>
      {tree.sections.map((section) => {
        const lineCount =
          section.blocks.length + section.roles.reduce((n, r) => n + r.header.length + r.bullets.length, 0);
        if (lineCount === 0) return null;
        return (
          <section key={section.id} className={styles.section} aria-label={sectionTitle(section)}>
            <h3 className={styles.sectionTitle}>{sectionTitle(section)}</h3>
            {section.roles.length > 0 ? (
              <ol className={styles.roles}>
                {section.roles.map((role) => (
                  <li key={role.id}>
                    {role.header.map((block) => (
                      <p key={block.id} className={styles.roleHeading}>
                        <Line block={block} authorship={changedBy[block.id]} />
                      </p>
                    ))}
                    {role.bullets.length > 0 && (
                      <ul className={styles.bullets}>
                        {role.bullets.map((block) => (
                          <li key={block.id}>
                            <Line block={block} authorship={changedBy[block.id]} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <ul className={styles.plainLines}>
                {section.blocks.map((block) => (
                  <li key={block.id}>
                    <Line block={block} authorship={changedBy[block.id]} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Line({ block, authorship }: { block: Block; authorship: Authorship | undefined }) {
  if (!authorship) return <>{block.text}</>;
  return (
    <span className={styles.changed}>
      {block.text}
      <span className={styles.changedTag}>{authorship === "user" ? "Edited by you" : "AI suggested"}</span>
    </span>
  );
}
