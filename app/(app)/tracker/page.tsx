import { TrackerBoard } from "@/components/tracker/TrackerBoard";

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Tracker</h2>
      <TrackerBoard />
    </div>
  );
}
