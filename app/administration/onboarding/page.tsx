import { redirect } from "next/navigation";

import { AdminOnboardingPanel } from "@/components/auth/admin-onboarding-panel";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function AdminOnboardingPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title="Configuration de l’établissement"
      subtitle="Confirmez votre adresse e-mail pour créer un établissement ou demander l’approbation d’une administration existante."
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      hideSidebarNav
    >
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8">
        <AdminOnboardingPanel />
      </div>
    </WorkspaceShell>
  );
}
