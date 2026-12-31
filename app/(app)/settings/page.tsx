import { SettingsPage } from "@/components/settings/SettingsPage";

export default function Page() {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Settings</h2>
      <SettingsPage />
    </div>
  );
}
