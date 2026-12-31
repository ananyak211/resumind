import { JobsPage } from "@/components/jobs/JobsPage";

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Jobs for you</h2>
      <JobsPage />
    </div>
  );
}
