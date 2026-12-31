import { InterviewPrepPage } from "@/components/interview-prep/InterviewPrepPage";

export default async function Page({ params }: { params: Promise<{ applicationId: string }> }) {
  const { applicationId } = await params;
  return <InterviewPrepPage applicationId={applicationId} />;
}
