import { CoverLetterDetail } from "@/components/cover-letters/CoverLetterDetail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CoverLetterDetail id={id} />;
}
