import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FormulaireSaisieNote } from "@/components/notes/FormulaireSaisieNote";

const mocks = vi.hoisted(() => ({
  creerMatierePersonnelle: vi.fn(),
  creerNote: vi.fn(),
  creerTrimestrePersonnel: vi.fn(),
  emettreMiseAJourNotes: vi.fn(),
  fetchMatieres: vi.fn(),
  choisirCalendrier: vi.fn(),
  fetchTrimestres: vi.fn(),
  fetchLiaisonsScolaires: vi.fn(),
}));

vi.mock("@/lib/api/notes", () => ({
  creerMatierePersonnelle: mocks.creerMatierePersonnelle,
  creerNote: mocks.creerNote,
  creerTrimestrePersonnel: mocks.creerTrimestrePersonnel,
  emettreMiseAJourNotes: mocks.emettreMiseAJourNotes,
  fetchMatieres: mocks.fetchMatieres,
  choisirCalendrier: mocks.choisirCalendrier,
  fetchTrimestres: mocks.fetchTrimestres,
}));

vi.mock("@/lib/api/ecole", () => ({
  fetchLiaisonsScolaires: mocks.fetchLiaisonsScolaires,
}));

const NOTE_CREE = {
  id: "n1",
  valeur: 15,
  coefficient: 1,
  typeEvaluation: "examen",
  dateEvaluation: "2025-02-11",
  commentaire: null,
  matiereId: "m1",
  trimestreId: null,
};

async function rendreFormulaire() {
  render(<FormulaireSaisieNote />);
  await screen.findByLabelText("Matière");
  await screen.findByLabelText("Valeur");
}

function soumettreFormulaire() {
  const formulaire = screen
    .getByLabelText("Matière")
    .closest("form") as HTMLFormElement;
  fireEvent.submit(formulaire);
}

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.creerMatierePersonnelle.mockResolvedValue({
    id: "m2",
    nom: "Informatique",
    code: null,
  });
  mocks.creerTrimestrePersonnel.mockResolvedValue({
    id: "t2",
    nom: "Semestre personnel",
    dateDebut: "2026-01-01",
    dateFin: "2026-06-30",
  });
  mocks.fetchMatieres.mockResolvedValue([{ id: "m1", nom: "Maths", code: "MAT" }]);
  mocks.fetchTrimestres.mockResolvedValue([
    { id: "t1", nom: "T1", dateDebut: null, dateFin: null },
  ]);
  mocks.fetchLiaisonsScolaires.mockResolvedValue([]);
  mocks.creerNote.mockResolvedValue({ ...NOTE_CREE });
  mocks.emettreMiseAJourNotes.mockImplementation(() => {});
});

describe("FormulaireSaisieNote", () => {
  it("désactive la saisie manuelle avec une liaison scolaire active", async () => {
    mocks.fetchLiaisonsScolaires.mockResolvedValue([
      {
        id: "liaison-1",
        etablissement_id: "etablissement-1",
        etablissement_nom: "Collège A",
        eleve_id: "eleve-1",
        eleve_nom: null,
        eleve_prenom: null,
        classe_id: "classe-1",
        classe_nom: "3ème A",
        statut: "actif",
        date_debut: "2026-09-01",
        can_revoke: false,
      },
    ]);

    render(<FormulaireSaisieNote />);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saisie manuelle désactivée",
    );
    expect(screen.queryByLabelText("Matière")).not.toBeInTheDocument();
  });

  it("bloque la soumission si la matière ou la valeur manquent", async () => {
    await rendreFormulaire();

    soumettreFormulaire();

    expect(
      screen.getByText("Sélectionnez une matière et saisissez une valeur."),
    ).toBeInTheDocument();
    expect(mocks.creerNote).not.toHaveBeenCalled();
  });

  it("soumet la note et notifie la liste (basic/crédit)", async () => {
    await rendreFormulaire();

    fireEvent.change(screen.getByLabelText("Matière"), {
      target: { value: "m1" },
    });
    fireEvent.change(screen.getByLabelText("Valeur"), {
      target: { value: "15" },
    });
    soumettreFormulaire();

    await waitFor(() => expect(mocks.creerNote).toHaveBeenCalledTimes(1));
    expect(mocks.creerNote).toHaveBeenCalledWith({
      matiereId: "m1",
      trimestreId: null,
      valeur: 15,
      typeEvaluation: "devoir",
      coefficient: 1,
      commentaire: null,
    });
    expect(mocks.emettreMiseAJourNotes).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(
        "Note enregistrée : elle apparaît dans la liste ci-dessous.",
      ),
    ).toBeInTheDocument();
  });

  it("n'est pas bloqué par le champ obligatoire de période lorsqu'il est masqué", async () => {
    await rendreFormulaire();
    const nomPeriode = document.querySelector<HTMLInputElement>(
      '[name="trimestre_personnel_nom"]',
    );
    expect(nomPeriode).not.toBeNull();
    expect(nomPeriode).not.toBeRequired();

    fireEvent.change(screen.getByLabelText("Matière"), {
      target: { value: "m1" },
    });
    fireEvent.change(screen.getByLabelText("Valeur"), {
      target: { value: "15" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Enregistrer la note" }),
    );

    await waitFor(() => expect(mocks.creerNote).toHaveBeenCalledTimes(1));
  });

  it("soumet un type d'évaluation personnalisé", async () => {
    await rendreFormulaire();

    fireEvent.change(screen.getByLabelText("Matière"), {
      target: { value: "m1" },
    });
    fireEvent.change(screen.getByLabelText("Valeur"), {
      target: { value: "15" },
    });
    fireEvent.change(screen.getByLabelText("Type d'évaluation"), {
      target: { value: "Interro-surprise" },
    });
    soumettreFormulaire();

    await waitFor(() =>
      expect(mocks.creerNote).toHaveBeenCalledWith(
        expect.objectContaining({ typeEvaluation: "Interro-surprise" }),
      ),
    );
  });

  it("affiche l'erreur renvoyée par l'API au lieu du succès", async () => {
    mocks.creerNote.mockRejectedValue(new Error("Valeur hors échelle"));
    await rendreFormulaire();

    fireEvent.change(screen.getByLabelText("Matière"), {
      target: { value: "m1" },
    });
    fireEvent.change(screen.getByLabelText("Valeur"), {
      target: { value: "30" },
    });
    soumettreFormulaire();

    expect(await screen.findByText("Valeur hors échelle")).toBeInTheDocument();
    expect(mocks.emettreMiseAJourNotes).not.toHaveBeenCalled();
  });

  it("crée puis sélectionne une matière personnelle", async () => {
    await rendreFormulaire();

    fireEvent.click(
      screen.getByRole("button", { name: "Ajouter une matière personnelle" }),
    );
    fireEvent.change(screen.getByLabelText("Nom de la matière personnelle"), {
      target: { value: "  Informatique  " },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Créer et sélectionner" }),
    );

    await waitFor(() =>
      expect(mocks.creerMatierePersonnelle).toHaveBeenCalledWith(
        "Informatique",
      ),
    );
    expect(await screen.findByLabelText("Matière")).toHaveValue("m2");
    expect(
      await screen.findByText("Matière « Informatique » ajoutée et sélectionnée."),
    ).toHaveAttribute("role", "status");
    expect(mocks.emettreMiseAJourNotes).toHaveBeenCalledTimes(1);
  });

  it("annonce les erreurs lors de l'ajout d'une matière personnelle", async () => {
    mocks.creerMatierePersonnelle.mockRejectedValue(
      new Error("Cette matière existe déjà."),
    );
    await rendreFormulaire();

    fireEvent.click(
      screen.getByRole("button", { name: "Ajouter une matière personnelle" }),
    );
    fireEvent.change(screen.getByLabelText("Nom de la matière personnelle"), {
      target: { value: "Informatique" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Créer et sélectionner" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cette matière existe déjà.",
    );
  });

  it("crée puis sélectionne une période personnelle", async () => {
    await rendreFormulaire();

    fireEvent.click(
      screen.getByRole("button", { name: "Ajouter une période personnelle" }),
    );
    expect(
      document.querySelector<HTMLInputElement>(
        '[name="trimestre_personnel_nom"]',
      ),
    ).toBeRequired();
    fireEvent.change(screen.getByLabelText("Nom de la période"), {
      target: { value: "  Semestre personnel  " },
    });
    fireEvent.change(screen.getByLabelText("Date de début (optionnelle)"), {
      target: { value: "2026-01-01" },
    });
    fireEvent.change(screen.getByLabelText("Date de fin (optionnelle)"), {
      target: { value: "2026-06-30" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Créer et sélectionner" }),
    );

    await waitFor(() =>
      expect(mocks.creerTrimestrePersonnel).toHaveBeenCalledWith(
        "Semestre personnel",
        "2026-01-01",
        "2026-06-30",
      ),
    );
    expect(await screen.findByLabelText(/^Période/)).toHaveValue("t2");
    expect(
      await screen.findByText("Période « Semestre personnel » ajoutée et sélectionnée."),
    ).toHaveAttribute("role", "status");
  });

  it("annonce les erreurs lors de l'ajout d'une période personnelle", async () => {
    mocks.creerTrimestrePersonnel.mockRejectedValue(
      new Error("Cette période existe déjà."),
    );
    await rendreFormulaire();

    fireEvent.click(
      screen.getByRole("button", { name: "Ajouter une période personnelle" }),
    );
    fireEvent.change(screen.getByLabelText("Nom de la période"), {
      target: { value: "Session" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Créer et sélectionner" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cette période existe déjà.",
    );
  });

  it("choisit d'avance la période du jour, et suit un passage aux semestres", async () => {
    const an = new Date().getMonth() >= 7 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const office = (id: string, nom: string, calendrier: string) => ({
      id, nom, calendrier, rang: 1, dateDebut: `${an}-08-01`, dateFin: null,
    });
    mocks.fetchTrimestres.mockResolvedValue([office("o1", "1er trimestre", "trimestre")]);
    mocks.choisirCalendrier.mockResolvedValue([office("o2", "1er semestre", "semestre")]);
    render(<FormulaireSaisieNote />);

    expect(await screen.findByLabelText(/^Période/)).toHaveValue("o1");
    fireEvent.click(screen.getByRole("button", { name: "Semestres" }));
    await waitFor(() => expect(screen.getByLabelText(/^Période/)).toHaveValue("o2"));
    expect(screen.getByRole("button", { name: "Semestres" })).toHaveAttribute("aria-pressed", "true");
  });
});
