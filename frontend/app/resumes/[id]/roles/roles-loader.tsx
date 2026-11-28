"use client";

import { use } from "react";

import { RolesForYouScreen } from "@/components/RolesForYouScreen";

export function RolesLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RolesForYouScreen resumeId={id} />;
}
