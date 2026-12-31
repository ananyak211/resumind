"use client";

import { motion, useReducedMotion, type Variants } from "framer-motion";
import { BarChart3, Briefcase, FileText, Layers, MessageCircle, Sparkles, Target, Timer, TrendingUp } from "lucide-react";

const EASE = [0.22, 1, 0.36, 1] as const;

const FEATURES = [
  {
    icon: Target,
    title: "Tailor for one job",
    id: "personalization",
    body: "Rewrite only the lines that matter for this role, and show the source sentence on every suggestion.",
    span: "sm:col-span-3 sm:row-span-2",
    lead: true,
  },
  {
    icon: BarChart3,
    title: "Score the resume",
    id: "analysis",
    body: "A quality score out of 100, with issues you can fix in the file.",
    span: "sm:col-span-3",
    lead: false,
  },
  {
    icon: MessageCircle,
    title: "Ask for an edit",
    id: "assistant",
    body: "Request a change in plain language. The same truth rules still apply.",
    span: "sm:col-span-3",
    lead: false,
  },
  {
    icon: FileText,
    title: "Write the letter",
    id: "cover-letters",
    body: "A cover letter built from the tailored resume, using facts already in the file.",
    span: "sm:col-span-2",
    lead: false,
  },
  {
    icon: Layers,
    title: "Keep every version",
    id: "version-library",
    body: "Master and tailored copies stay separate, with a diff for what changed.",
    span: "sm:col-span-2",
    lead: false,
  },
  {
    icon: Briefcase,
    title: "Find matching roles",
    id: "job-recommendations",
    body: "Open jobs ranked by how well your master resume covers the requirements.",
    span: "sm:col-span-2",
    lead: false,
  },
  {
    icon: TrendingUp,
    title: "Track what you sent",
    id: "tracker",
    body: "Each application stays linked to the resume version that went out.",
    span: "sm:col-span-2",
    lead: false,
  },
  {
    icon: Sparkles,
    title: "Prep from your work",
    id: "interview-prep",
    body: "Likely questions and talking points drawn from facts already on the resume.",
    span: "sm:col-span-2",
    lead: false,
  },
  {
    icon: Timer,
    title: "See what gets replies",
    id: "insights",
    body: "Which roles, versions, and coverage levels are actually getting responses.",
    span: "sm:col-span-2",
    lead: false,
  },
];

const HOVER_SPRING = { type: "spring", stiffness: 300, damping: 20 } as const;

export function FeatureGrid() {
  const reduced = useReducedMotion();

  const iconVariants: Variants = {
    rest: { scale: 1, rotate: 0 },
    hover: reduced ? { scale: 1, rotate: 0 } : { scale: 1.15, rotate: -6, transition: HOVER_SPRING },
  };

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
      {FEATURES.map((feature, index) => {
        const shadow = feature.lead ? "0 24px 48px -16px rgba(11, 31, 58, 0.55)" : "0 20px 40px -18px rgba(21, 94, 239, 0.35)";
        const cardVariants: Variants = {
          hidden: reduced ? { opacity: 0 } : { opacity: 0, y: 18 },
          rest: {
            opacity: 1,
            y: 0,
            boxShadow: "0 0 0 0 rgba(0, 0, 0, 0)",
            transition: { duration: reduced ? 0.15 : 0.45, delay: reduced ? 0 : index * 0.05, ease: EASE },
          },
          hover: reduced ? { boxShadow: shadow } : { y: -8, boxShadow: shadow, transition: HOVER_SPRING },
        };

        return (
          <motion.a
            key={feature.id}
            id={feature.id}
            href={`#${feature.id}`}
            variants={cardVariants}
            initial="hidden"
            whileInView="rest"
            viewport={{ once: true, amount: 0.3 }}
            whileHover="hover"
            whileTap={reduced ? undefined : { scale: 0.98 }}
            className={`flex scroll-mt-24 flex-col justify-between gap-6 rounded-[10px] p-6 transition-colors ${feature.span} ${
              feature.lead
                ? "min-h-[240px] bg-[#0B1F3A] text-white hover:bg-[#132a4d] sm:min-h-[320px]"
                : "border border-border bg-white hover:border-primary/40"
            }`}
          >
            <motion.span variants={iconVariants} className="inline-flex w-fit">
              <feature.icon className={`size-5 ${feature.lead ? "text-[#7dd3fc]" : "text-primary"}`} aria-hidden="true" />
            </motion.span>
            <div>
              <h3 className={`font-display ${feature.lead ? "text-3xl sm:text-4xl" : "text-xl"}`}>{feature.title}</h3>
              <p className={`mt-2 text-sm leading-relaxed ${feature.lead ? "max-w-md text-white/80" : "text-muted-foreground"}`}>
                {feature.body}
              </p>
            </div>
          </motion.a>
        );
      })}
    </div>
  );
}
