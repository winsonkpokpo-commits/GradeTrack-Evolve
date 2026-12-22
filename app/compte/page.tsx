import { redirect } from "next/navigation";

import { SuppressionCompte } from "@/components/compte/suppression-compte";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function ComptePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?auth_error=session");

  return (
    <WorkspaceShell
      title="Mon compte"
      subtitle="Vos informations de connexion"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
    >
      <div className="max-w-2xl space-y-6">
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <h2 className="text-base font-semibold text-slate-900">Compte</h2>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="text-slate-500">Adresse e-mail</dt>
            <dd className="break-all text-slate-900">{user.email ?? "—"}</dd>
            <dt className="text-slate-500">Rôle</dt>
            <dd className="text-slate-900">{ROLE_LABELS[user.role]}</dd>
          </dl>
        </section>
        {user.role === "eleve" || user.role === "parent" ? (
          <SuppressionCompte role={user.role} />
        ) : (
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 text-sm text-slate-700 shadow-card">
            <h2 className="text-base font-semibold text-slate-900">Supprimer mon compte</h2>
            <p className="mt-2">
              Un compte professeur ou administrateur est rattaché à un établissement : sa suppression passe par
              l’administrateur de votre école.
            </p>
          </section>
        )}
      </div>
    </WorkspaceShell>
  );
}
