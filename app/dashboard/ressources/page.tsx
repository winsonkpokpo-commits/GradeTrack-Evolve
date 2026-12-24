import { redirect } from "next/navigation";

import { RessourcesPanel } from "@/components/dashboard/ressources-panel";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export default async function RessourcesPage() {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title={t("Ressources")}
      subtitle={t("Des cours et des exercices choisis pour vous aider.")}
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="ressources"
    >
      <RessourcesPanel />
    </WorkspaceShell>
  );
}
