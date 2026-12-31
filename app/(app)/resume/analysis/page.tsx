import { AnalysisPage } from "@/components/analysis/AnalysisPage";

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Resume analysis</h2>
      <AnalysisPage />
    </div>
  );
}
