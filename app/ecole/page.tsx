import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SchoolConsentPanel } from "@/components/school/school-consent-panel";
import { StudentNavigation } from "@/components/dashboard/student-navigation";
import { LogoutButton } from "@/components/logout-button";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Espace scolaire | GradeTrack",
};

export default async function EcolePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const mode =
    user.role === "eleve"
      ? "eleve"
      : user.role === "professeur" || user.role === "admin_etablissement"
        ? "personnel"
        : null;

  if (!mode) redirect(getRoleHomePath(user.role));

  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-12">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            {mode === "eleve" ? "Mon espace scolaire" : "Gestion scolaire"}
          </h1>
          <p className="mt-1 text-sm uppercase tracking-wide text-slate-500">
            {ROLE_LABELS[user.role]}
          </p>
        </div>
        {mode === "eleve" ? (
          <StudentNavigation currentPage="school" />
        ) : null}
        <LogoutButton />
      </header>

      <SchoolConsentPanel mode={mode} />

      <p className="mt-10 border-t border-slate-200 pt-4 text-sm text-slate-500">
        Connecté en tant que{" "}
        <span className="font-medium text-slate-700">{user.email ?? "—"}</span>
      </p>
    </main>
  );
}
