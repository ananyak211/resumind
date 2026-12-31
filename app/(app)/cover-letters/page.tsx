import { CoverLettersList } from "@/components/cover-letters/CoverLettersList";
import { NewCoverLetterForm } from "@/components/cover-letters/NewCoverLetterForm";

export default function Page() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">New cover letter</h2>
        <NewCoverLetterForm />
      </div>
      <div className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">Your cover letters</h2>
        <CoverLettersList />
      </div>
    </div>
  );
}
