import { redirect } from "next/navigation";

import { ProgressionDashboard } from "@/components/dashboard/progression-dashboard";
import { RecommandationsPanel } from "@/components/dashboard/recommandations-panel";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title="Ma progression"
      subtitle="Cockpit analytique, simulateur d’impact et recommandations personnalisées"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="progression"
      quickActionHref="/dashboard/notes"
      quickActionLabel="Mes notes"
    >
      <div className="space-y-6">
        <ProgressionDashboard />
        <RecommandationsPanel />
      </div>
    </WorkspaceShell>
  );
}
