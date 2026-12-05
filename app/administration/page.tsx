import Link from "next/link";
import { redirect } from "next/navigation";

import { AdminRequestsPanel } from "@/components/school/admin-requests-panel";
import { LogoutButton } from "@/components/logout-button";
import { getRoleHomePath } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function AdministrationPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "admin_etablissement") {
    redirect(getRoleHomePath(user.role));
  }

  return (
    <main className="mx-auto w-full max-w-4xl space-y-8 px-6 py-12">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Administration établissement
          </h1>
          <p className="mt-1 text-sm uppercase tracking-wide text-slate-500">
            Administrateur
          </p>
        </div>
        <div className="flex items-center gap-4">
          <Link
            href="/ecole"
            className="font-semibold text-indigo-700 underline underline-offset-2"
          >
            Invitations et liaisons scolaires
          </Link>
          <LogoutButton />
        </div>
      </header>
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <AdminRequestsPanel />
      </section>
    </main>
  );
}