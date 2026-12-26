"use client";

import { ParentInvitationClaim } from "@/components/auth/parent-invitation-claim";
import { FamilyLinksPanel } from "@/components/dashboard/family-links-panel";
import { MesExamens } from "@/components/dashboard/mes-examens";
import { ProgressionDashboard } from "@/components/dashboard/progression-dashboard";
import { RecommandationsPanel } from "@/components/dashboard/recommandations-panel";
import { RevisionsDuJourCard } from "@/components/revision/review-session";
import { AFaire } from "@/components/school/a-faire";
import { EntraideAccueil } from "@/components/school/entraide-accueil";
import { MesExercices } from "@/components/school/mes-exercices";
import { MesRattrapages } from "@/components/school/mes-rattrapages";
import { MesQuiz } from "@/components/school/mes-quiz";
import { MonCahier } from "@/components/school/mon-cahier";
import { TeacherInvitationClaim } from "@/components/school/teacher-invitation-claim";
import { FilNouveautes } from "@/components/suivi/fil-nouveautes";
import { Photo } from "@/components/ui/photo";
import { useT } from "@/lib/langue/contexte";

/** D'abord ce qu'il faut faire aujourd'hui et la moyenne, puis le travail des professeurs, les matières, enfin les réglages. */
export function AccueilEleve({ prenom }: { prenom?: string }) {
  const t = useT();
  return (
    <div className="space-y-4">
      <TeacherInvitationClaim />
      <ProgressionDashboard
        accueil={
          <section className="relative isolate flex min-h-[26rem] flex-col justify-end overflow-hidden rounded-3xl p-5 text-white has-[nav]:pt-44 sm:p-10 sm:has-[nav]:pt-24">
            <Photo nom="duo" prioritaire taille="(min-width: 1024px) 46rem, 100vw" />
            <h1 className="break-words text-5xl font-bold leading-[1.05] sm:text-6xl">
              {t("Bonjour{0}", prenom ? ` ${prenom}` : "")}
            </h1>
            <AFaire />
            <RevisionsDuJourCard />
          </section>
        }
      >
        {/* Sans école, ces blocs sont vides et disparaissent. */}
        <div className="flex flex-col gap-4 empty:hidden lg:flex-row lg:items-start">
          <div className="min-w-0 space-y-4 empty:hidden lg:flex-[3]">
            <MesExercices />
            <MesQuiz />
            <MesRattrapages />
            <MonCahier />
            <EntraideAccueil />
          </div>
          <div className="min-w-0 empty:hidden lg:flex-[2]">
            <FilNouveautes lien={{ href: "/ecole", texte: t("Voir mes bulletins et mes absences") }} />
          </div>
        </div>
        <MesExamens accueil />
        <RecommandationsPanel />
      </ProgressionDashboard>
      <div className="space-y-4 pt-8">
        <ParentInvitationClaim role="eleve" />
        <FamilyLinksPanel />
      </div>
    </div>
  );
}
