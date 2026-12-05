import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ListeNotes } from "@/components/notes/ListeNotes";

const mocks = vi.hoisted(() => {
  let auditeurActif: (() => void) | null = null;
  return {
    fetchMatieres: vi.fn(),
    fetchTrimestres: vi.fn(),
    fetchNotes: vi.fn(),
    fetchLiaisonsScolaires: vi.fn(),
    supprimerNote: vi.fn(),
    souscrireAuxMisesAJourNotes: vi.fn((auditeur: () => void) => {
      auditeurActif = auditeur;
      return () => {
        auditeurActif = null;
      };
    }),
    notifier: () => {
      auditeurActif?.();
    },
  };
});

vi.mock("@/lib/api/notes", () => ({
  fetchMatieres: mocks.fetchMatieres,
  fetchNotes: mocks.fetchNotes,
  fetchTrimestres: mocks.fetchTrimestres,
  supprimerNote: mocks.supprimerNote,
  souscrireAuxMisesAJourNotes: mocks.souscrireAuxMisesAJourNotes,
}));

vi.mock("@/lib/api/ecole", () => ({
  fetchLiaisonsScolaires: mocks.fetchLiaisonsScolaires,
}));

const NOTE_1 = {
  id: "n1",
  valeur: 14,
  coefficient: 1,
  typeEvaluation: "controle",
  dateEvaluation: "2025-01-10",
  commentaire: null,
  matiereId: "m1",
  trimestreId: "t1",
};

const NOTE_2 = {
  id: "n2",
  valeur: 16,
  coefficient: 2,
  typeEvaluation: "examen",
  dateEvaluation: "2025-02-11",
  commentaire: null,
  matiereId: "m2",
  trimestreId: "t2",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetchMatieres.mockResolvedValue([
    { id: "m1", nom: "Maths", code: null },
    { id: "m2", nom: "Physique", code: null },
  ]);
  mocks.fetchTrimestres.mockResolvedValue([
    { id: "t1", nom: "T1", dateDebut: null, dateFin: null },
    { id: "t2", nom: "T2", dateDebut: null, dateFin: null },
  ]);
  mocks.fetchLiaisonsScolaires.mockResolvedValue([]);
  mocks.supprimerNote.mockResolvedValue(undefined);

  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("ListeNotes", () => {
  it("conserve l’historique sans proposer de suppression en mode scolaire actif", async () => {
    mocks.fetchNotes.mockResolvedValue([NOTE_1]);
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

    render(<ListeNotes />);

    expect(await screen.findByText("controle")).toBeInTheDocument();
    expect(screen.queryByText("Supprimer")).not.toBeInTheDocument();
  });

  it("affiche la liste des notes chargées", async () => {
    mocks.fetchNotes.mockResolvedValue([NOTE_1, NOTE_2]);
    render(<ListeNotes />);

    expect(await screen.findByText("controle")).toBeInTheDocument();
    expect(screen.getByText("examen")).toBeInTheDocument();

    expect(mocks.fetchNotes).toHaveBeenCalledTimes(1);
  });

  it("confirme la suppression avant d'enlever une note de la liste", async () => {
    mocks.fetchNotes.mockResolvedValue([NOTE_1]);
    render(<ListeNotes />);
    await screen.findByText("controle");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Supprimer la note de Maths du 10/01/2025",
      }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(mocks.supprimerNote).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(mocks.supprimerNote).not.toHaveBeenCalled();
    expect(screen.getByText("controle")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Supprimer la note de Maths du 10/01/2025",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Supprimer la note" }),
    );

    await waitFor(() =>
      expect(mocks.supprimerNote).toHaveBeenCalledWith("n1"),
    );
    expect(
      await screen.findByText("Aucune note pour le moment avec ces filtres."),
    ).toBeInTheDocument();
  });

  it("affiche une erreur et conserve la note si la suppression échoue", async () => {
    mocks.fetchNotes.mockResolvedValue([NOTE_1]);
    mocks.supprimerNote.mockRejectedValue(new Error("Suppression refusée"));
    render(<ListeNotes />);
    await screen.findByText("controle");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Supprimer la note de Maths du 10/01/2025",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Supprimer la note" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Suppression refusée",
    );
    expect(screen.getByText("controle")).toBeInTheDocument();
  });

  it("n'affiche pas l'état vide si le chargement des notes échoue", async () => {
    mocks.fetchNotes.mockRejectedValue(
      new Error("Impossible de joindre l’API à http://localhost:8000."),
    );
    render(<ListeNotes />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de joindre l’API à http://localhost:8000.",
    );
    expect(
      screen.queryByText("Aucune note pour le moment avec ces filtres."),
    ).not.toBeInTheDocument();
  });

  it("permet de relancer le chargement après une erreur réseau", async () => {
    mocks.fetchNotes
      .mockRejectedValueOnce(new Error("API indisponible"))
      .mockResolvedValue([NOTE_1]);
    render(<ListeNotes />);

    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));

    expect(await screen.findByText("controle")).toBeInTheDocument();
    expect(mocks.fetchNotes).toHaveBeenCalledTimes(2);
  });

  it("filtre par matière", async () => {
    mocks.fetchNotes.mockResolvedValue([NOTE_1]);
    render(<ListeNotes />);
    await screen.findByText("controle");

    fireEvent.change(screen.getByLabelText("Matière"), {
      target: { value: "m1" },
    });

    await waitFor(() =>
      expect(mocks.fetchNotes).toHaveBeenLastCalledWith({
        matiereId: "m1",
        trimestreId: undefined,
      }),
    );
  });

  it("filtre par trimestre", async () => {
    mocks.fetchNotes.mockResolvedValue([NOTE_1]);
    render(<ListeNotes />);
    await screen.findByText("controle");

    fireEvent.change(screen.getByLabelText("Trimestre"), {
      target: { value: "t2" },
    });

    await waitFor(() =>
      expect(mocks.fetchNotes).toHaveBeenLastCalledWith({
        matiereId: undefined,
        trimestreId: "t2",
      }),
    );
  });

  it("se rafraîchit via souscrireAuxMisesAJourNotes", async () => {
    mocks.fetchNotes
      .mockResolvedValueOnce([NOTE_1])
      .mockResolvedValue([NOTE_1, NOTE_2]);

    render(<ListeNotes />);
    await screen.findByText("controle");
    expect(screen.queryByText("examen")).not.toBeInTheDocument();
    expect(mocks.fetchNotes).toHaveBeenCalledTimes(1);
    expect(mocks.souscrireAuxMisesAJourNotes).toHaveBeenCalled();

    mocks.notifier();

    expect(await screen.findByText("examen")).toBeInTheDocument();
    expect(mocks.fetchNotes).toHaveBeenCalledTimes(2);
  });

  it("télécharge le CSV avec les notes chargées", async () => {
    mocks.fetchNotes.mockImplementation(({ trimestreId }) =>
      Promise.resolve(trimestreId === "t1" ? [NOTE_1] : [NOTE_1, NOTE_2]),
    );
    const blobs: Blob[] = [];
    const createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return "blob:notes-test";
    });
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    const telechargements: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function (this: HTMLAnchorElement) {
        telechargements.push(this.download);
      },
    );

    render(<ListeNotes />);
    await screen.findByText("controle");
    fireEvent.change(screen.getByLabelText("Trimestre"), {
      target: { value: "t1" },
    });
    await waitFor(() =>
      expect(mocks.fetchNotes).toHaveBeenLastCalledWith({
        matiereId: undefined,
        trimestreId: "t1",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText("examen")).not.toBeInTheDocument(),
    );
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole("button", { name: "Exporter CSV" }));

    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(blobs[0].type).toBe("text/csv;charset=utf-8");
    const csv = await blobs[0].text();
    expect(csv).toContain('"Maths";"T1"');
    expect(csv).not.toContain("Physique");
    expect(telechargements[0]).toMatch(/^notes-\d{4}-\d{2}-\d{2}\.csv$/);
    vi.runOnlyPendingTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:notes-test");
  });

  it("ouvre l’impression du navigateur pour le PDF", async () => {
    mocks.fetchNotes.mockResolvedValue([NOTE_1]);
    const impression = vi
      .spyOn(window, "print")
      .mockImplementation(() => undefined);
    render(<ListeNotes />);
    await screen.findByText("controle");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Imprimer ou enregistrer les notes en PDF",
      }),
    );

    expect(impression).toHaveBeenCalledOnce();
  });
});