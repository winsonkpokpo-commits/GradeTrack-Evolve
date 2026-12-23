"use client";

import { useCallback, useState } from "react";

import { AbsencesEcole } from "@/components/school/absences-ecole";
import { AnnoncesPanel } from "@/components/school/annonces-panel";
import { Signalements } from "@/components/school/signalements";
import { JournalExports } from "@/components/school/journal-exports";
import { SurveillanceEcole } from "@/components/school/eleves-a-surveiller";
import { EquipeDirection } from "@/components/school/equipe-direction";
import { ProfessorWorkspace } from "@/components/school/professor-workspace";
import { TableauBordEcole } from "@/components/school/tableau-bord-ecole";

/** Relie le tableau de bord à la gestion des classes : ouvrir une classe, recharger. */
export function AdministrationEcole() {
  const [version, setVersion] = useState(0);
  const [demande, setDemande] = useState<{ classeId: string } | null>(null);
  const recharger = useCallback(() => setVersion((v) => v + 1), []);

  return (
    <>
      <TableauBordEcole version={version} onOuvrirClasse={(classeId) => setDemande({ classeId })} />
      <Signalements />
      <SurveillanceEcole />
      <AbsencesEcole />
      <AnnoncesPanel />
      <EquipeDirection />
      <ProfessorWorkspace isAdmin demande={demande} onModification={recharger} />
      <JournalExports />
    </>
  );
}
