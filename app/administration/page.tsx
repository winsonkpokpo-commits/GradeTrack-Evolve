import { redirect } from "next/navigation";

import { ProfilEtablissement } from "@/components/school/profil-etablissement";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { AdminRequestsPanel } from "@/components/school/admin-requests-panel";
import { ProfessorWorkspace } from "@/components/school/professor-workspace";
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
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <AdminRequestsPanel />
        </div>
        <ProfessorWorkspace isAdmin />
      </div>
    </WorkspaceShell>
  );
}
