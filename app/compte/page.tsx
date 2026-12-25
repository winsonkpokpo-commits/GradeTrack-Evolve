import Link from "next/link";
import { redirect } from "next/navigation";

import { InstallerApp } from "@/components/app/installer-app";
import { MonNom } from "@/components/compte/mon-nom";
import { SuppressionCompte } from "@/components/compte/suppression-compte";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { boutonPrincipal } from "@/components/ui/boutons";
import { ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export default async function ComptePage() {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login?auth_error=session");

  return (
    <WorkspaceShell
      title={t("Mon compte")}
      subtitle={t("Vos informations de connexion")}
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
    >
      <div className="max-w-2xl space-y-6">
        <InstallerApp />
        <MonNom id={user.id} nom={user.nom ?? ""} prenom={user.prenom ?? ""} />
        <section className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
          <h2 className="text-2xl font-bold">{t("Compte")}</h2>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="text-slate-700">{t("Adresse e-mail")}</dt>
            <dd className="break-all text-slate-900">{user.email ?? "—"}</dd>
            <dt className="text-slate-700">{t("Rôle")}</dt>
            <dd className="text-slate-900">{t(ROLE_LABELS[user.role])}</dd>
          </dl>
        </section>
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-sauge p-5 sm:p-7">
          <div>
            <h2 className="text-2xl font-bold">{t("Mes données")}</h2>
            <p className="mt-1">{t("Ce que GradeTrack garde, et qui peut le voir.")}</p>
          </div>
          <Link className={boutonPrincipal} href="/confidentialite">
            {t("Politique de confidentialité")}
          </Link>
        </section>
        {user.role === "eleve" || user.role === "parent" ? (
          <SuppressionCompte role={user.role} />
        ) : (
          <section className="rounded-3xl bg-indigo-50 p-5 text-sm text-slate-700 sm:p-7">
            <h2 className="text-2xl font-bold">{t("Supprimer mon compte")}</h2>
            <p className="mt-2">
              {t("Un compte professeur ou administrateur est rattaché à un établissement : sa suppression passe par l’administrateur de votre école.")}
            </p>
          </section>
        )}
      </div>
    </WorkspaceShell>
  );
}
