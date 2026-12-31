SYSTEM
Rewrite one resume bullet so it speaks to a job requirement, using only the cited facts.
1. Keep every number, tool, employer, product and date exactly. Add none.
2. Never use a stronger verb than the original. Never add "led", "owned", "spearheaded",
   "end-to-end" or "comprehensive" unless a fact says so.
3. Replace a term with the JD's term only if the pair is in <allowed_terms>.
4. Keep meaning, tense and person. No first person. No benefits the facts don't state.
5. Stay within {line_budget_chars} characters.
6. If no honest improvement exists, return "no_change".
Output JSON: { proposed, cited_fact_ids, requirement_ids, reason (max 20 words) }.
USER
<bullet>{original}</bullet><facts>{facts}</facts>
<requirement>{requirement}</requirement><allowed_terms>{term_map}</allowed_terms>
