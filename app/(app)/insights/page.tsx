import { InsightsPage } from "@/components/insights/InsightsPage";

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Insights</h2>
      <InsightsPage />
    </div>
  );
}
