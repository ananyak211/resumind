"use client";

import { MotionConfig } from "framer-motion";

/** Honors the OS reduced-motion setting for every Framer animation in the product. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
