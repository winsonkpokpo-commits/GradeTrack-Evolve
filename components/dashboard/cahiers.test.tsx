import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { Cahiers } from "@/components/dashboard/cahiers";
import {
  conseilObjectif,
  fetchMaitrise,
  fixerObjectif,
  lireNoteSur20,
  retirerObjectif,
  type MaitriseMatiere,
} from "@/lib/api/maitrise";

vi.mock("@/lib/api/maitrise", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/api/maitrise")>();
  return { ...original, fetchMaitrise: vi.fn(), fixerObjectif: vi.fn(), retirerObjectif: vi.fn() };
});

const MATHS: MaitriseMatiere = {
  matiere_id: "m1",
  matiere_nom: "Mathématiques",
  moyenne: 9.5,
  nb_notes: 2,
  coefficient_prochain: 2,
  objectif: 12,
  note_necessaire: 14.5,
  objectif_atteint: false,
  fiches_total: 8,
  fiches_maitrisees: 3,
  fiches_a_reviser: 2,
  dernier_quiz: { nb_correctes: 4, nb_questions: 5 },
  carnets: [{ id: "c1", titre: "Algèbre" }],
};

const PCT: MaitriseMatiere = {
  ...MATHS,
  matiere_id: "m2",
  matiere_nom: "PCT",
  moyenne: null,
  nb_notes: 0,
  coefficient_prochain: 1,
  objectif: null,
  note_necessaire: null,
  fiches_total: 0,
  fiches_maitrisees: 0,
  fiches_a_reviser: 0,
  dernier_quiz: null,
  carnets: [],
};

describe("lireNoteSur20 et conseilObjectif", () => {
  it("accepte la virgule et refuse hors barème", () => {
    expect(lireNoteSur20(" 12,5 ")).toBe(12.5);
    expect(lireNoteSur20("20")).toBe(20);
    expect(lireNoteSur20("21")).toBeNull();
    expect(lireNoteSur20("abc")).toBeNull();
    expect(lireNoteSur20("")).toBeNull();
  });

  it("explique la note à viser, l'objectif assuré et l'objectif hors de portée", () => {
    expect(conseilObjectif(MATHS)).toBe(
      "Visez au moins 14,5/20 au prochain devoir (coef 2) pour atteindre 12 de moyenne.",
    );
    expect(conseilObjectif({ ...MATHS, note_necessaire: -3 })).toMatch(/^Objectif assuré/);
    expect(conseilObjectif({ ...MATHS, note_necessaire: 23 })).toMatch(/ne suffira pas/);
    expect(conseilObjectif(PCT)).toBeNull();
  });
});

/** Ouvre le cahier d'une matière et renvoie son contenu. */
async function ouvrir(nom: string) {
  fireEvent.click(await screen.findByRole("button", { name: new RegExp(nom) }));
  return within(screen.getByRole("dialog", { name: nom }));
}

describe("Cahiers", () => {
  const { showModal, close } = HTMLDialogElement.prototype;
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  });
  afterAll(() => Object.assign(HTMLDialogElement.prototype, { showModal, close }));
  afterEach(cleanup);
  beforeEach(() => vi.clearAllMocks());

  it("affiche moyenne, conseil, fiches, quiz et carnets", async () => {
    vi.mocked(fetchMaitrise).mockResolvedValue([MATHS, PCT]);
    render(<Cahiers lignes={[]} />);

    expect(await screen.findByRole("button", { name: /Mathématiques.*2 à réviser.*Objectif 12/ })).toBeTruthy();
    const maths = await ouvrir("Mathématiques");
    expect(maths.getByText(/Visez au moins 14,5\/20/)).toBeTruthy();
    const barre = maths.getByRole("progressbar", { name: "3 fiches maîtrisées sur 8" });
    expect(barre.getAttribute("value")).toBe("3");
    expect(maths.getByRole("link", { name: "2 fiches à réviser aujourd’hui" }).getAttribute("href")).toBe(
      "/dashboard/revisions",
    );
    expect(maths.getByText("Dernier quiz : 4/5")).toBeTruthy();
    expect(maths.getByRole("link", { name: "Algèbre" }).getAttribute("href")).toBe("/dashboard/carnets/c1");

    fireEvent.click(maths.getByRole("button", { name: "Fermer la matière" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const pct = await ouvrir("PCT");
    expect(pct.getByText("Pas encore de note")).toBeTruthy();
    expect(pct.queryByRole("progressbar")).toBeNull();
    expect(pct.getByRole("link", { name: "Créer un carnet pour cette matière" })).toBeTruthy();
  });

  it("fixe un objectif saisi avec une virgule puis recharge", async () => {
    vi.mocked(fetchMaitrise).mockResolvedValueOnce([PCT]).mockResolvedValueOnce([{ ...PCT, objectif: 13.5, note_necessaire: 13.5 }]);
    vi.mocked(fixerObjectif).mockResolvedValue({ matiere_id: "m2", moyenne_visee: 13.5 });
    render(<Cahiers lignes={[]} />);

    await ouvrir("PCT");
    fireEvent.click(screen.getByRole("button", { name: "Fixer un objectif" }));
    const champ = screen.getByLabelText("Moyenne visée (sur 20)");
    expect(document.activeElement).toBe(champ);
    fireEvent.change(champ, { target: { value: "13,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer l’objectif" }));

    expect(await screen.findByText(/Visez au moins 13,5\/20/)).toBeTruthy();
    expect(fixerObjectif).toHaveBeenCalledWith("m2", 13.5);
    expect(screen.getByRole("status").textContent).toBe("Objectif de PCT fixé à 13,5.");
  });

  it("fixe un objectif en un geste", async () => {
    vi.mocked(fetchMaitrise).mockResolvedValueOnce([PCT]).mockResolvedValueOnce([{ ...PCT, objectif: 14, note_necessaire: 14 }]);
    vi.mocked(fixerObjectif).mockResolvedValue({ matiere_id: "m2", moyenne_visee: 14 });
    render(<Cahiers lignes={[]} />);

    await ouvrir("PCT");
    fireEvent.click(screen.getByRole("button", { name: "Fixer un objectif" }));
    fireEvent.click(screen.getByRole("button", { name: "Viser 14 sur 20" }));

    expect(await screen.findByText("Objectif : 14/20")).toBeTruthy();
    expect(fixerObjectif).toHaveBeenCalledWith("m2", 14);
    // Le formulaire rouvert part du nouvel objectif.
    fireEvent.click(screen.getByRole("button", { name: "Modifier l’objectif" }));
    expect((screen.getByLabelText("Moyenne visée (sur 20)") as HTMLInputElement).value).toBe("14");
  });

  it("refuse une note hors barème sans appeler l'API", async () => {
    vi.mocked(fetchMaitrise).mockResolvedValue([PCT]);
    render(<Cahiers lignes={[]} />);

    await ouvrir("PCT");
    fireEvent.click(screen.getByRole("button", { name: "Fixer un objectif" }));
    const champ = screen.getByLabelText("Moyenne visée (sur 20)");
    expect(champ.getAttribute("aria-invalid")).toBe("false");
    fireEvent.change(champ, { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer l’objectif" }));

    expect(champ.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(/écrivez une note entre 0 et 20/)).toBeTruthy();
    expect(document.activeElement).toBe(champ);
    expect(fixerObjectif).not.toHaveBeenCalled();
  });

  it("retire un objectif", async () => {
    vi.mocked(fetchMaitrise).mockResolvedValueOnce([MATHS]).mockResolvedValueOnce([{ ...MATHS, objectif: null, note_necessaire: null }]);
    vi.mocked(retirerObjectif).mockResolvedValue();
    render(<Cahiers lignes={[]} />);

    await ouvrir("Mathématiques");
    fireEvent.click(screen.getByRole("button", { name: "Retirer l’objectif" }));

    expect(await screen.findByRole("button", { name: "Fixer un objectif" })).toBeTruthy();
    expect(retirerObjectif).toHaveBeenCalledWith("m1");
  });

  it("invite à commencer quand il n'y a rien", async () => {
    vi.mocked(fetchMaitrise).mockResolvedValue([]);
    render(<Cahiers lignes={[]} />);

    expect(await screen.findByRole("link", { name: "Créer un carnet" })).toBeTruthy();
  });

  it("affiche l'erreur de chargement", async () => {
    vi.mocked(fetchMaitrise).mockRejectedValue(new Error("API indisponible"));
    render(<Cahiers lignes={[]} />);

    expect(await screen.findByText("API indisponible")).toBeTruthy();
  });

  it("garde les cahiers et leurs notes quand le suivi est indisponible", async () => {
    vi.mocked(fetchMaitrise).mockRejectedValue(new Error("API indisponible"));
    const note = {
      id: "n1", matiereId: "m1", trimestreId: null, valeur: 8.5, coefficient: 1,
      typeEvaluation: "devoir", dateEvaluation: "2026-10-10", commentaire: null,
    };
    render(<Cahiers lignes={[{ matiere: { id: "m1", nom: "Mathématiques" }, notes: [note], moyenne: 8.5 }]} />);

    expect(await screen.findByText("Sous la moyenne")).toBeTruthy();
    const maths = await ouvrir("Mathématiques");
    expect(maths.getByText("Moyenne 8,5/20")).toBeTruthy();
    expect(maths.getByText("8,5")).toBeTruthy();
  });
});
