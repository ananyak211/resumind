"use client";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const FAQ_ITEMS = [
  { q: "Is it free?", a: "Resumind is free during beta. Pricing after beta will be announced in advance." },
  { q: "Will it change my resume's format?", a: "No. Your DOCX keeps its original fonts, styles and margins - exports edit text in place, never regenerate the file." },
  { q: "Does it invent experience?", a: "No. Every suggestion is checked against the facts already in your resume before you ever see it - nothing is added that you didn't put there." },
  { q: "Which files are supported?", a: "DOCX is recommended for the best fidelity; PDF is supported too, rendered into one of three ATS-safe templates." },
  { q: "Is my data private?", a: "Your files stay private, encrypted, and are never used to train any model. You can export or delete all your data at any time from Settings." },
  { q: "Can I edit suggestions?", a: "Yes. Every suggestion is a card you can accept, edit, or reject - nothing is applied automatically." },
];

/** PRD 3.1 FAQ accordion. */
export function Faq() {
  return (
    <Accordion type="single" collapsible className="mx-auto max-w-2xl">
      {FAQ_ITEMS.map((item, i) => (
        <AccordionItem key={item.q} value={`item-${i}`} className="border-border">
          <AccordionTrigger className="text-left text-base">{item.q}</AccordionTrigger>
          <AccordionContent className="text-muted-foreground">{item.a}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
