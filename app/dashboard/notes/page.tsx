import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { FormulaireSaisieNote } from "@/components/notes/FormulaireSaisieNote";
import { ListeNotes } from "@/components/notes/ListeNotes";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

type SectionCarteProps = {
  titre: string;
  sousTitre?: string;
  children: ReactNode;
  className?: string;
};

function SectionCarte({
  titre,
  sousTitre,
  children,
  className = "",
}: SectionCarteProps) {
  return (
    <section
      className={`rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card sm:p-6 ${className}`}
    >
      <div className="mb-4 border-b border-slate-100 pb-3">
        <h2 className="text-base font-semibold text-slate-900">{titre}</h2>
        {sousTitre ? (
          <p className="mt-0.5 text-xs text-slate-500">{sousTitre}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export default async function NotesPage() {
  const user = await getSessionUser();

  if (!user) {
    redirect("/login");
  }
  if (user.role !== "eleve") {
    redirect(getRoleHomePath(user.role));
  }

  return (
    <WorkspaceShell
      title="Mes notes"
      subtitle="Saisie rapide, vue par matière, recherche et export CSV / PDF"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="notes"
    >
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <SectionCarte
          titre="Saisir une note"
          sousTitre="Mode autonome uniquement"
          className="xl:sticky xl:top-24 xl:col-span-5"
        >
          <FormulaireSaisieNote />
        </SectionCarte>

        <SectionCarte
          titre="Consulter mes notes"
          sousTitre="Historique complet, filtres et exports"
          className="xl:col-span-7"
        >
          <ListeNotes />
        </SectionCarte>
      </div>
    </WorkspaceShell>
  );
}
