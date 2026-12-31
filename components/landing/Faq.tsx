"use client";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export const FAQ_ITEMS = [
  {
    q: "Is it free?",
    a: "Resumind is free during beta. If pricing changes after beta, it will be announced in advance.",
  },
  {
    q: "Will it change my resume's format?",
    a: "No. A DOCX download keeps the original fonts, styles, and margins. Exports edit text in the existing file and do not rebuild the document.",
  },
  {
    q: "Does it invent experience?",
    a: "No. Every suggestion is checked against facts already in your resume before you see it. Nothing new is added unless you confirm it first.",
  },
  {
    q: "Which files are supported?",
    a: "DOCX is recommended for the closest match to your original file. PDF is supported too, and is rendered into an ATS-safe template.",
  },
  {
    q: "Is my data private?",
    a: "Your files stay private and are never used to train a model. You can export or delete all of your data from Settings.",
  },
  {
    q: "Can I edit suggestions?",
    a: "Yes. Each suggestion is a card you can accept, edit, or reject. Nothing is applied automatically.",
  },
];

/** FAQ accordion for the landing page. */
export function Faq() {
  return (
    <Accordion type="single" collapsible className="mx-auto max-w-2xl">
      {FAQ_ITEMS.map((item, i) => (
        <AccordionItem key={item.q} value={`item-${i}`} className="border-border">
          <AccordionTrigger className="text-left text-base font-semibold">{item.q}</AccordionTrigger>
          <AccordionContent className="text-muted-foreground">{item.a}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
