import { redirect } from "next/navigation";

import { FilNouveautes } from "@/components/suivi/fil-nouveautes";
import { ProgressionDashboard } from "@/components/dashboard/progression-dashboard";
import { RevisionsDuJourCard } from "@/components/revision/review-session";
import { MesQuiz } from "@/components/school/mes-quiz";
import { MonCahier } from "@/components/school/mon-cahier";
import { MaitrisePanel } from "@/components/dashboard/maitrise-panel";
import { RecommandationsPanel } from "@/components/dashboard/recommandations-panel";
import { FamilyLinksPanel } from "@/components/dashboard/family-links-panel";
import { ParentInvitationClaim } from "@/components/auth/parent-invitation-claim";
import { TeacherInvitationClaim } from "@/components/school/teacher-invitation-claim";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?auth_error=session");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title="Ma progression"
      subtitle="Ce qui compte aujourd’hui, vos matières et vos progrès, en un coup d’œil."
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="progression"
      quickActionHref="/dashboard/notes"
      quickActionLabel="Mes notes"
    >
      <div className="space-y-6">
        <RevisionsDuJourCard />
        <MonCahier />
        <MesQuiz />
        <FilNouveautes lien={{ href: "/ecole", texte: "Voir mes bulletins et mes absences" }} />
        <MaitrisePanel />
        <ProgressionDashboard />
        <RecommandationsPanel />
        <TeacherInvitationClaim />
        <ParentInvitationClaim role="eleve" />
        <FamilyLinksPanel />
      </div>
    </WorkspaceShell>
  );
}
