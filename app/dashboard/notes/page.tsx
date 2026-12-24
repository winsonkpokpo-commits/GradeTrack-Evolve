import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { FormulaireSaisieNote } from "@/components/notes/FormulaireSaisieNote";
import { ListeNotes } from "@/components/notes/ListeNotes";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export default async function NotesPage() {
  const t = await traducteurServeur();
  const user = await getSessionUser();

  if (!user) {
    redirect("/login");
  }
  if (user.role !== "eleve") {
    redirect(getRoleHomePath(user.role));
  }

  return (
    <WorkspaceShell
      title={t("Mes notes")}
      subtitle={t("Retrouvez une note, comparez vos matières, imprimez.")}
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="notes"
    >
      {/* Élève lié à une école : la saisie laisse place à un message, la liste prend toute la largeur. */}
      <div className="grid items-start gap-6 xl:grid-cols-[24rem_minmax(0,1fr)] xl:has-[[data-verrou]]:grid-cols-1">
        <section aria-label={t("Saisir une note")} className="has-[form]:rounded-3xl has-[form]:bg-indigo-50 has-[form]:p-5 sm:has-[form]:p-7">
          <h2 className="mb-4 hidden text-2xl font-bold [section:has(form)>&]:block">{t("Ajouter une note")}</h2>
          <FormulaireSaisieNote />
        </section>
        <ListeNotes />
      </div>
    </WorkspaceShell>
  );
}
