import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { AdminRequestsPanel } from "@/components/school/admin-requests-panel";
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
      subtitle="Validation des demandes d’accès et gouvernance de l’établissement"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      quickActionHref="/ecole"
      quickActionLabel="Invitations & liaisons"
    >
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <AdminRequestsPanel />
      </div>
    </WorkspaceShell>
  );
}
