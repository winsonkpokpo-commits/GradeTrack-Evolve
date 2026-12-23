import { redirect } from "next/navigation";

import { ProfilEtablissement } from "@/components/school/profil-etablissement";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { AdministrationEcole } from "@/components/school/administration-ecole";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function AdministrationPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "admin_etablissement") {
    redirect(getRoleHomePath(user.role));
  }

  return (
    <WorkspaceShell
      title="Administration établissement"
      subtitle="Demandes d’accès, classes, référentiels, professeurs et notes officielles"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      quickActionHref="/ecole"
      quickActionLabel="Invitations & liaisons"
    >
      <div className="space-y-8">
        <ProfilEtablissement />
        <AdministrationEcole />
      </div>
    </WorkspaceShell>
  );
}
