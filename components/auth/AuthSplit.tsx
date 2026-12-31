import Link from "next/link";
import type { ReactNode } from "react";

import { LandingHeader } from "@/components/landing/Header";
import { MarketingFooter } from "@/components/marketing/Footer";
import { MarketingShell } from "@/components/marketing/MarketingShell";

const PROMISES = [
  { index: "01", title: "Your format stays yours", body: "A DOCX download keeps the original fonts, styles, and margins." },
  { index: "02", title: "Facts only", body: "Every suggestion cites a line already in your resume." },
  { index: "03", title: "You approve every change", body: "Nothing is applied until you accept it." },
] as const;

interface Props {
  title: string;
  lede: string;
  switchPrompt: string;
  switchHref: string;
  switchLabel: string;
  children: ReactNode;
}

/** Split auth layout: navy proof rail on desktop, form on the right, form-only on mobile. */
export function AuthSplit({ title, lede, switchPrompt, switchHref, switchLabel, children }: Props) {
  return (
    <MarketingShell>
      <LandingHeader />
      <main id="main" className="mx-auto grid min-h-[calc(100vh-4.5rem)] max-w-6xl lg:grid-cols-2">
        <aside className="hidden flex-col justify-between bg-[#0B1F3A] px-10 py-14 text-white lg:flex">
          <div>
            <p className="font-italic text-lg text-white/70">Free during beta</p>
            <h2 className="font-display mt-4 max-w-md text-4xl leading-tight">One resume. Tailored for every job.</h2>
          </div>
          <ol className="flex flex-col gap-6">
            {PROMISES.map((item) => (
              <li key={item.index} className="grid grid-cols-[3.5rem_1fr] gap-4">
                <span className="font-display text-2xl text-[#7dd3fc]">{item.index}</span>
                <div>
                  <p className="font-display text-xl">{item.title}</p>
                  <p className="font-italic mt-1 text-base text-white/75">{item.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </aside>

        <section className="flex flex-col justify-center px-4 py-12 sm:px-10">
          <div className="mx-auto flex w-full max-w-md flex-col gap-6">
            <div className="flex flex-col gap-2">
              <h1 className="font-display text-4xl">{title}</h1>
              <p className="font-italic text-lg text-muted-foreground">{lede}</p>
            </div>
            <ul className="flex flex-col gap-2 lg:hidden">
              {PROMISES.map((item) => (
                <li key={item.index} className="text-sm text-muted-foreground">
                  <span className="font-display text-primary">{item.index}</span> {item.title}
                </li>
              ))}
            </ul>
            {children}
            <p className="text-sm text-muted-foreground">
              {switchPrompt}{" "}
              <Link href={switchHref} className="font-semibold text-foreground underline underline-offset-4">
                {switchLabel}
              </Link>
            </p>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </MarketingShell>
  );
}
