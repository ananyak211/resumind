import { TailorWorkspace } from "@/components/tailor/TailorWorkspace";

export default async function Page({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <TailorWorkspace sessionId={sessionId} />;
}
