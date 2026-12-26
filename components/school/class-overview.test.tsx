import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ClassOverview } from "@/components/school/class-overview";
import { fetchMoyennesClasse, type MoyenneMatiere, type MoyennesClasse } from "@/lib/api/moyennes";
import { afficherMoyenne, afficherRang, decrireAnomalie, periodeEnCours, sousLeSeuil } from "@/lib/classe/moyennes";

vi.mock("@/lib/api/moyennes");
vi.mock("@/components/school/graphes-classe", () => ({ GraphesClasse: () => null }));

const maths = (valeurs: Partial<MoyenneMatiere>): MoyenneMatiere => ({
  matiere_id: "m1", interrogations: null, devoirs: [], composition: null, moyenne: null, rang: null,
  ex_aequo: false, etat: "incomplete", ...valeurs,
});
const MOYENNES: MoyennesClasse = {
  calendrier: "trimestre",
  periodes: [
    { rang: 1, trimestre_id: "t1", nom: "Trimestre 1", date_debut: "2020-09-14", date_fin: "2020-12-20" },
    { rang: 2, trimestre_id: "t2", nom: "Trimestre 2", date_debut: "2999-01-04", date_fin: null },
  ],
  matieres: [
    { matiere_id: "m1", nom: "Maths", coefficient: 4, moyenne: 9.5, min: 8, max: 11, nb_eleves: 2, nb_sous_moyenne: 1 },
    { matiere_id: "m2", nom: "SVT", coefficient: 2, moyenne: null, min: null, max: null, nb_eleves: 0, nb_sous_moyenne: 0 },
  ],
  eleves: [
    { eleve_id: "e1", nom: "TEST", prenom: "Ama", moyenne: 11, rang: 1, ex_aequo: false, etat: "provisoire",
      matieres: [maths({ interrogations: 12, devoirs: [10, 11], composition: 11, moyenne: 11, rang: 1, etat: "complete" })] },
    { eleve_id: "e2", nom: "TEST", prenom: "Bio", moyenne: 8, rang: 2, ex_aequo: false, etat: "provisoire",
      matieres: [maths({ interrogations: 8, devoirs: [8], composition: 8, moyenne: 8, rang: 2, etat: "complete" })] },
    { eleve_id: "e3", nom: "TEST", prenom: "Coffi", moyenne: null, rang: null, ex_aequo: false, etat: "incomplete",
      matieres: [maths({})] },
  ],
  anomalies: [
    { rang: 1, matiere_id: "m1", matiere: "Maths", manque: [], eleves_sans_saisie: 1 },
    { rang: 1, matiere_id: "m2", matiere: "SVT", manque: ["interrogation", "composition"], eleves_sans_saisie: 0 },
  ],
  notes_isolees: 2,
};
const TRIMESTRES = MOYENNES.periodes.map((p) => ({ ...p, id: p.trimestre_id, classe_id: "c1" }));

function afficher(onSaisir = vi.fn()) {
  render(
    <ClassOverview classeId="c1" eleves={[]} maquette={[]} notes={[]} onSaisir={onSaisir} trimestres={TRIMESTRES as never} />,
  );
  return onSaisir;
}

describe("ClassOverview", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchMoyennesClasse).mockResolvedValue(MOYENNES);
  });

  it("ouvre sur la période en cours et signale ce qui manque", async () => {
    const onSaisir = afficher();
    const alerte = await screen.findByRole("region", { name: "À compléter avant le bulletin" });
    expect(fetchMoyennesClasse).toHaveBeenCalledWith("c1", 1);
    expect(alerte).toHaveTextContent("SVT : aucune interrogation, pas de composition");
    expect(alerte).toHaveTextContent("Maths : 1 élève sans note, ni absent, ni dispensé");
    expect(alerte).toHaveTextContent("2 notes saisies avant les évaluations ne comptent pas");
    fireEvent.click(within(alerte).getByRole("button", { name: "Ouvrir les évaluations" }));
    expect(onSaisir).toHaveBeenCalled();
  });

  it("classe les élèves, avec la mention provisoire, puis montre le détail d’une matière", async () => {
    afficher();
    expect(await screen.findByRole("row", { name: "Ama TEST 1er 11,00 provisoire Bilan Ama TEST" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: "Coffi TEST — Incomplète Bilan Coffi TEST" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Moyenne affichée"), { target: { value: "m1" } });
    expect(screen.getByRole("row", { name: "Ama TEST 1er 12,00 10,00 · 11,00 11,00 11,00 Bilan Ama TEST" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Élèves à accompagner" }).parentElement).toHaveTextContent(
      "Bio TESTPoint faible : Maths (8,00/20)8,00/20",
    );
  });

  it("change de période, et propose de réessayer après une erreur", async () => {
    afficher();
    await screen.findByRole("option", { name: "Trimestre 2" });
    vi.mocked(fetchMoyennesClasse).mockRejectedValueOnce(new Error("Refusé."));
    fireEvent.change(screen.getByLabelText("Période"), { target: { value: "" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Refusé.");
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(fetchMoyennesClasse).toHaveBeenLastCalledWith("c1", null));
    expect(await screen.findByText(/SVT \(Trimestre 1\)/)).toBeInTheDocument();
  });

  it("annonce des moyennes définitives quand rien ne manque", async () => {
    vi.mocked(fetchMoyennesClasse).mockResolvedValue({
      ...MOYENNES, anomalies: [], notes_isolees: 0,
      eleves: MOYENNES.eleves.slice(0, 2).map((e) => ({ ...e, etat: "complete" as const })),
    });
    afficher();
    expect(await screen.findByText(/les moyennes de cette période sont définitives/)).toBeInTheDocument();
    expect(screen.queryByText("provisoire")).toBeNull();
  });
});

describe("affichage des moyennes", () => {
  it("arrondit, classe et décrit comme sur un bulletin", () => {
    expect([afficherMoyenne(34 / 3), afficherMoyenne(null)]).toEqual(["11,33", "—"]);
    expect([afficherRang(1, true), afficherRang(4, false), afficherRang(null, false)]).toEqual(["1er ex", "4e", "—"]);
    expect([sousLeSeuil(9.996, 10), sousLeSeuil(9.99, 10), sousLeSeuil(null, 10)]).toEqual([false, true, false]);
    expect(decrireAnomalie({ rang: 1, matiere_id: "m", matiere: "M", manque: ["devoir"], eleves_sans_saisie: 2 })).toBe(
      "aucun devoir, 2 élèves sans note, ni absent, ni dispensé",
    );
    expect(periodeEnCours(TRIMESTRES, "2026-12-23")).toBe(1);
    expect(periodeEnCours(TRIMESTRES, "2020-01-01")).toBeNull();
  });
});
