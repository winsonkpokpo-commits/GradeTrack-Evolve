import { redirect } from "next/navigation";

import { AccueilEleve } from "@/components/dashboard/accueil-eleve";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export default async function DashboardPage() {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login?auth_error=session");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title={t("Ma progression")}
      subtitle={t("Votre travail, vos cahiers et vos progrès.")}
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="progression"
      sansEntete
    >
      <AccueilEleve prenom={user.prenom} />
    </WorkspaceShell>
  );
}
