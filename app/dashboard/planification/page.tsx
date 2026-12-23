import { redirect } from "next/navigation";

import { PlanificationPanel } from "@/components/dashboard/planification-panel";
import { MonCahier } from "@/components/school/mon-cahier";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function PlanificationPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title="Ma planification"
      subtitle="Grille hebdomadaire des disponibilités, plans d’étude et suivi des séances"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="planification"
    >
      <div className="space-y-6">
        <MonCahier />
        <PlanificationPanel />
      </div>
    </WorkspaceShell>
  );
}
