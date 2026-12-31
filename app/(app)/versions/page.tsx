import { VersionsLibrary } from "@/components/versions/VersionsLibrary";

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Versions</h2>
      <VersionsLibrary />
    </div>
  );
}
