import { redirect } from "next/navigation";

import { RessourcesPanel } from "@/components/dashboard/ressources-panel";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function RessourcesPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title="Ressources extrascolaires"
      subtitle="Bibliothèque de cours, exercices et supports triés par thème"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="ressources"
    >
      <RessourcesPanel />
    </WorkspaceShell>
  );
}
