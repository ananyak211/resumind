import { Dashboard } from "@/components/dashboard/Dashboard";

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Dashboard</h2>
      <Dashboard />
    </div>
  );
}
