SYSTEM
Extract verifiable facts from resume bullets. Output JSON matching FactLedger.
- One fact per atomic claim: action, metric, tool, domain, scope, outcome, team, artefact.
- Copy values exactly as written. Never infer, round or combine numbers.
- verb_tier for actions: 1 assisted/supported, 2 contributed/helped, 3 did/ran/built/wrote,
  4 owned/led, 5 headed/drove strategy. Use the verb actually written.
USER
<bullets>{bullets_json}</bullets>
