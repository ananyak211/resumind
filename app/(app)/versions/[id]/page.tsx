import { VersionDetail } from "@/components/versions/VersionDetail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <VersionDetail versionId={id} />;
}
