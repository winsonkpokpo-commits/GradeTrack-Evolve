import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { GraphesClasse } from "@/components/school/graphes-classe";
import type { EleveClasse, MaquetteItem, NoteOfficielle } from "@/lib/api/ecole";
import { evolutionClasse, repartitionMoyennes } from "@/lib/classe/evolution";
import { syntheseClasse } from "@/lib/classe/synthese";

const eleve = (id: string) => ({ eleve_id: id, inscription_id: id, nom: "Test", prenom: id, email: `${id}@example.test` }) as EleveClasse;
const ELEVES = [eleve("Awa"), eleve("Koffi")];
const MAQUETTE = [
  { matiere_id: "m", matiere_nom: "Maths", coefficient: 3 },
  { matiere_id: "f", matiere_nom: "Français", coefficient: 1 },
] as MaquetteItem[];
const note = (eleve_id: string, matiere_id: string, valeur: number, date_evaluation: string) =>
  ({ eleve_id, matiere_id, valeur, date_evaluation, coefficient: 1, trimestre_id: null }) as NoteOfficielle;
const NOTES = [
  note("Awa", "m", 8, "2026-10-05"),
  note("Awa", "f", 16, "2026-10-20"),
  note("Koffi", "m", 14, "2026-10-05"),
  note("Awa", "m", 12, "2026-12-01"),
  note("Parti", "m", 0, "2026-12-01"),
];

afterEach(cleanup);

describe("evolutionClasse", () => {
  it("pondère par matière, garde les mois vides et ignore les anciens élèves", () => {
    const points = evolutionClasse({ eleves: ELEVES, maquette: MAQUETTE, notes: NOTES, eleveId: "Awa" });
    // Octobre : Awa (8×3 + 16)/4 = 10, Koffi 14 → classe 12.
    expect(points).toEqual([
      { mois: "2026-10", classe: 12, eleve: 10, nbNotes: 3 },
      { mois: "2026-11", classe: null, eleve: null, nbNotes: 0 },
      { mois: "2026-12", classe: 12, eleve: 12, nbNotes: 1 },
    ]);
    expect(evolutionClasse({ eleves: ELEVES, maquette: MAQUETTE, notes: NOTES, matiereId: "m" })[0].classe).toBe(11);
  });

  it("range chaque moyenne dans une seule tranche", () => {
    const syntheses = [0, 5, 9.99, 10, 16, 20].map((moyenneGenerale) => ({ moyenneGenerale }) as never);
    expect(repartitionMoyennes(syntheses).map((t) => t.nombre)).toEqual([1, 1, 1, 1, 0, 0, 2]);
  });
});

describe("GraphesClasse", () => {
  const syntheses = syntheseClasse({ eleves: ELEVES, maquette: MAQUETTE, notes: NOTES }).eleves;

  it("compare un élève à la classe, au clavier comme en tableau", () => {
    render(<GraphesClasse eleves={ELEVES} maquette={MAQUETTE} notes={NOTES} syntheses={syntheses} />);
    fireEvent.change(screen.getByLabelText("Comparer un élève à la classe"), { target: { value: "Awa" } });
    const octobre = screen.getByRole("button", { name: "octobre 2026 : classe 12/20, Awa Test 10/20" });
    fireEvent.focus(octobre);
    expect(screen.getByText("3 notes")).toBeInTheDocument();
    const table = screen.getByRole("table", { hidden: true });
    expect(within(table).getAllByRole("row", { hidden: true })).toHaveLength(4);
  });

  it("explique l’absence de courbe avec un seul mois", () => {
    render(<GraphesClasse eleves={ELEVES} maquette={MAQUETTE} notes={NOTES.slice(0, 3)} syntheses={syntheses} />);
    expect(screen.getByText(/deux mois différents/)).toBeInTheDocument();
  });
});
