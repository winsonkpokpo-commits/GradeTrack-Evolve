import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProfessorWorkspace } from "@/components/school/professor-workspace";
import * as ecoleApi from "@/lib/api/ecole";
import * as notesApi from "@/lib/api/notes";

vi.mock("@/lib/api/ecole", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/ecole")>(
    "@/lib/api/ecole",
  );
  return {
    ...actual,
    fetchClassesScolairesGerees: vi.fn(),
    fetchEtablissementsAdmin: vi.fn(),
    fetchElevesClasse: vi.fn(),
    fetchMaquetteClasse: vi.fn(),
    fetchTrimestresClasse: vi.fn(),
    fetchEmploiDuTempsClasse: vi.fn(),
    fetchNotesOfficiellesClasse: vi.fn(),
    creerNoteOfficielleClasse: vi.fn(),
  };
});

vi.mock("@/lib/api/notes", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/notes")>(
    "@/lib/api/notes",
  );
  return {
    ...actual,
    fetchMatieres: vi.fn(),
  };
});

describe("ProfessorWorkspace", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(ecoleApi.fetchClassesScolairesGerees).mockResolvedValue([
      {
        id: "c1",
        etablissement_id: "e1",
        etablissement_nom: "Lycée A",
        nom: "1ère S",
        niveau: "1ère",
        annee_scolaire: "2026-2027",
      },
    ]);
    vi.mocked(ecoleApi.fetchEtablissementsAdmin).mockResolvedValue([]);
    vi.mocked(notesApi.fetchMatieres).mockResolvedValue([
      { id: "m1", nom: "Mathématiques", code: "MAT" },
    ]);
    vi.mocked(ecoleApi.fetchElevesClasse).mockResolvedValue([
      {
        inscription_id: "insc-1",
        liaison_id: "liaison-1",
        eleve_id: "el-1",
        nom: "Dupont",
        prenom: "Lina",
        email: "lina@eleve.fr",
        date_debut: "2026-09-01",
      },
    ]);
    vi.mocked(ecoleApi.fetchMaquetteClasse).mockResolvedValue([
      {
        id: "maq-1",
        etablissement_id: "e1",
        classe_id: "c1",
        matiere_id: "m1",
        matiere_nom: "Mathématiques",
        coefficient: 2,
        objectifs: null,
        annee_scolaire: "2026-2027",
      },
    ]);
    vi.mocked(ecoleApi.fetchTrimestresClasse).mockResolvedValue([
      {
        id: "t1",
        classe_id: "c1",
        nom: "Trimestre 1",
        date_debut: "2026-09-01",
        date_fin: "2026-11-30",
      },
    ]);
    vi.mocked(ecoleApi.fetchEmploiDuTempsClasse).mockResolvedValue([]);
    vi.mocked(ecoleApi.fetchNotesOfficiellesClasse).mockResolvedValue([]);
    vi.mocked(ecoleApi.creerNoteOfficielleClasse).mockResolvedValue({
      id: "n-off-1",
      eleve_id: "el-1",
      inscription_id: "insc-1",
      matiere_id: "m1",
      trimestre_id: "t1",
      valeur: 17,
      coefficient: 2,
      date_evaluation: "2026-10-12",
      type_evaluation: "devoir",
      commentaire: null,
      saisie_par_utilisateur_id: "prof-1",
    });
  });

  it("affiche la classe gérée et publie une note officielle", async () => {
    render(<ProfessorWorkspace />);

    expect(await screen.findByLabelText("Élève inscrit")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Note (/20)"), {
      target: { value: "17" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Publier la note officielle" }),
    );

    await waitFor(() =>
      expect(ecoleApi.creerNoteOfficielleClasse).toHaveBeenCalledWith("c1", {
        inscription_id: "insc-1",
        matiere_id: "m1",
        trimestre_id: null,
        valeur: 17,
        coefficient: 1,
        type_evaluation: "devoir",
        commentaire: null,
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Note officielle enregistrée.",
    );
  });
});
