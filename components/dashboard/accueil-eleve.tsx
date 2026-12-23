import { ParentInvitationClaim } from "@/components/auth/parent-invitation-claim";
import { FamilyLinksPanel } from "@/components/dashboard/family-links-panel";
import { ProgressionDashboard } from "@/components/dashboard/progression-dashboard";
import { RecommandationsPanel } from "@/components/dashboard/recommandations-panel";
import { RevisionsDuJourCard } from "@/components/revision/review-session";
import { MesQuiz } from "@/components/school/mes-quiz";
import { MonCahier } from "@/components/school/mon-cahier";
import { TeacherInvitationClaim } from "@/components/school/teacher-invitation-claim";
import { FilNouveautes } from "@/components/suivi/fil-nouveautes";

/** D'abord ce qu'il faut faire aujourd'hui, puis la moyenne et les cahiers, enfin les réglages. */
export function AccueilEleve() {
  return (
    <div className="space-y-10">
      <TeacherInvitationClaim />
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <div className="min-w-0 space-y-6 xl:flex-1">
          <RevisionsDuJourCard />
          <MonCahier />
          <MesQuiz />
        </div>
        {/* Sans école, le fil est vide et la colonne disparaît. */}
        <div className="shrink-0 empty:hidden xl:w-[22rem]">
          <FilNouveautes lien={{ href: "/ecole", texte: "Voir mes bulletins et mes absences" }} />
        </div>
      </div>
      <ProgressionDashboard />
      <RecommandationsPanel />
      <ParentInvitationClaim role="eleve" />
      <FamilyLinksPanel />
    </div>
  );
}
