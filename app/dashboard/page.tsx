import { redirect } from "next/navigation";

import { ProgressionDashboard } from "@/components/dashboard/progression-dashboard";
import { LogoutButton } from "@/components/logout-button";
import { getRoleHomePath } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-12">
      <header className="mb-10 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Ma progression</h1>
          <p className="mt-1 text-sm uppercase tracking-wide text-slate-500">Élève</p>
        </div>
        <LogoutButton />
      </header>
      <ProgressionDashboard />
      <p className="mt-10 border-t border-slate-200 pt-4 text-sm text-slate-500">
        Connecté en tant que <span className="font-medium text-slate-700">{user.email ?? "—"}</span>
      </p>
    </main>
  );
}
