"use client";

import { useState } from "react";
import { House, Landmark, Megaphone, School, UsersRound } from "lucide-react";

import { AbsencesEcole } from "@/components/school/absences-ecole";
import { AnnoncesPanel } from "@/components/school/annonces-panel";
import { SurveillanceEcole } from "@/components/school/eleves-a-surveiller";
import { EquipeDirection } from "@/components/school/equipe-direction";
import { JournalExports } from "@/components/school/journal-exports";
import { ProfessorWorkspace, type DemandeClasse } from "@/components/school/professor-workspace";
import { ProfilEtablissement } from "@/components/school/profil-etablissement";
import { Signalements } from "@/components/school/signalements";
import { TableauBordEcole } from "@/components/school/tableau-bord-ecole";
import { Onglets } from "@/components/ui/onglets";
import { useT } from "@/lib/langue/contexte";

const RUBRIQUES = [
  { id: "accueil" as const, label: "Aujourd’hui", icone: House },
  { id: "classes" as const, label: "Classes", icone: School },
  { id: "annonces" as const, label: "Annonces", icone: Megaphone },
  { id: "equipe" as const, label: "Équipe", icone: UsersRound },
  { id: "ecole" as const, label: "École", icone: Landmark },
];

/** L'espace de la direction, une rubrique à la fois. Chaque rubrique se recharge quand on y revient. */
export function AdministrationEcole() {
  const t = useT();
  const [rubrique, setRubrique] = useState<(typeof RUBRIQUES)[number]["id"]>("accueil");
  const [demande, setDemande] = useState<DemandeClasse | null>(null);

  return (
    <div className="space-y-4">
      <Onglets
        actif={rubrique}
        label={t("Rubriques de l’école")}
        onChange={(id) => {
          setDemande(null);
          setRubrique(id);
        }}
        onglets={RUBRIQUES.map((r) => ({ ...r, label: t(r.label) }))}
        prefixe="rubrique"
      />
      <div aria-labelledby={`rubrique-${rubrique}`} className="space-y-4" role="tabpanel">
        {rubrique === "accueil" ? (
          <>
            <TableauBordEcole
              onAnnoncer={() => setRubrique("annonces")}
              onOuvrirClasse={(classeId, onglet) => {
                setDemande({ classeId, onglet });
                setRubrique("classes");
              }}
            />
            <Signalements />
            <AbsencesEcole />
            <SurveillanceEcole />
          </>
        ) : null}
        {rubrique === "classes" ? <ProfessorWorkspace demande={demande} isAdmin /> : null}
        {rubrique === "annonces" ? <AnnoncesPanel /> : null}
        {rubrique === "equipe" ? <EquipeDirection /> : null}
        {rubrique === "ecole" ? (
          <>
            <ProfilEtablissement />
            <JournalExports />
          </>
        ) : null}
      </div>
    </div>
  );
}
