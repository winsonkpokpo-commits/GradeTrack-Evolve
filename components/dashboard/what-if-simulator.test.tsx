import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { WhatIfSimulator } from "@/components/dashboard/what-if-simulator";
import type { MatiereOption, NoteDetail } from "@/lib/api/notes";

const MATIERES: MatiereOption[] = [
  { id: "m1", nom: "Mathématiques", code: "MAT" },
  { id: "m2", nom: "Anglais", code: "ANG" },
];

const NOTES: NoteDetail[] = [
  {
    id: "n1",
    matiereId: "m1",
    trimestreId: "t1",
    valeur: 12,
    coefficient: 2,
    typeEvaluation: "devoir",
    dateEvaluation: "2026-10-01",
    commentaire: null,
  },
];

describe("WhatIfSimulator", () => {
  afterEach(cleanup);

  it("calcule la moyenne projetée et le delta selon les presets", () => {
    render(
      <WhatIfSimulator
        matieres={MATIERES}
        notes={NOTES}
        moyenneActuelle={12}
      />,
    );

    // Par défaut : note 15 coef 2 avec existante 12 coef 2 => (24 + 30)/4 = 13,50
    expect(screen.getAllByText("13,50 / 20").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("+1,50 pts")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "18/20" }));
    // (24 + 36)/4 = 15,00 (+3,00 pts)
    expect(screen.getAllByText("15,00 / 20").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("+3,00 pts")).toBeInTheDocument();
  });
});
