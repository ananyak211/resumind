import { Suspense } from "react";

import { RolesLoader } from "./roles-loader";

export default function RolesPage({ params }: PageProps<"/resumes/[id]/roles">) {
  return (
    <main id="main" className="page">
      <Suspense fallback={<p>Loading…</p>}>
        <RolesLoader params={params} />
      </Suspense>
    </main>
  );
}
