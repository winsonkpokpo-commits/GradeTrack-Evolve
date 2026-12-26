import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ExercicesClassePanel } from "@/components/school/exercices-classe-panel";
import { MesExercices } from "@/components/school/mes-exercices";
import * as cahier from "@/lib/api/cahier";
import * as api from "@/lib/api/exercices-classe";

vi.mock("@/lib/api/cahier");
vi.mock("@/lib/api/exercices-classe", async (original) => ({
  ...(await original<typeof api>()),
  fetchExercicesClasse: vi.fn(),
  proposerExercice: vi.fn(),
  enregistrerExercice: vi.fn(),
  fetchExerciceClasse: vi.fn(),
  envoyerExercice: vi.fn(),
  supprimerExerciceClasse: vi.fn(),
  fetchMesExercices: vi.fn(),
  ouvrirExercice: vi.fn(),
  noterMonExercice: vi.fn(),
}));

const COURS = "La loi d'Ohm relie la tension, l'intensité et la résistance : U = R × I. On mesure U en volts.";
const version = (nom: string, confirmee: boolean | null = true): api.VersionClasse => ({
  enonce: `Situation ${nom}`,
  questions: [{ enonce: `Question ${nom}`, indices: ["Pensez à la règle"], corrige: "On divise.", reponse: "2 A", confirmee }],
});
const niveaux: api.NiveauxClasse = { bases: version("bases"), consolider: version("consolider"), approfondir: version("approfondir", false) };
const resume = (plus: Partial<api.ExerciceResume> = {}): api.ExerciceResume => ({
  id: "x1", matiere_id: "m1", matiere: "PCT", titre: "Loi d'Ohm", publie_le: null, modifiable: true, nb_eleves: 3, nb_faits: 0, ...plus,
});
const clic = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const onglet = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(cahier.fetchCahier).mockResolvedValue({ matieres: [{ matiere_id: "m1", nom: "PCT" }], seances: [], documents: [] });
  vi.mocked(api.fetchExercicesClasse).mockResolvedValue([]);
});
afterEach(cleanup);

describe("Exercices en trois niveaux du professeur", () => {
  it("n'envoie qu'après la relecture des trois niveaux, sans doublon après une coupure", async () => {
    vi.mocked(api.proposerExercice).mockResolvedValue({ titre: "Loi d'Ohm", niveaux, restantes: 9 });
    vi.mocked(api.enregistrerExercice).mockResolvedValue({ id: "x1" });
    vi.mocked(api.envoyerExercice).mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue(undefined);
    render(<ExercicesClassePanel classe={{ nom: "6e A", nombre: 12 }} classeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Nouvel exercice" }));
    expect(screen.getByRole("button", { name: "Préparer les trois niveaux" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Texte du cours/), { target: { value: COURS } });
    clic("Préparer les trois niveaux");
    expect(await screen.findByRole("heading", { name: "Relisez les trois niveaux" })).toHaveFocus();
    expect(screen.getByLabelText("Titre")).toHaveValue("Loi d'Ohm");
    expect(screen.getByText("Résultat retrouvé par Eureka")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Envoyer en 6e A" })).toBeDisabled();
    onglet("Consolider");
    expect(screen.getByText("À relire avant l’envoi : Approfondir.")).toBeInTheDocument();
    onglet("Approfondir");
    expect(screen.getByText(/Eureka n’a pas retrouvé ce résultat/)).toBeInTheDocument();
    clic("Corriger la question 1");
    fireEvent.change(screen.getByLabelText("Résultat final"), { target: { value: "3 A" } });
    clic("Ajouter un indice");
    clic("Terminé");
    // Reprise par le professeur : l'avis d'Eureka disparaît.
    expect(screen.queryByText(/Eureka n’a pas retrouvé/)).not.toBeInTheDocument();
    clic("Envoyer en 6e A");
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    clic("Envoyer en 6e A");
    expect(await screen.findByText(/Exercice envoyé/)).toBeInTheDocument();
    expect(vi.mocked(api.enregistrerExercice).mock.calls.map((c) => c[1])).toEqual([null, "x1"]);
    const envoye = vi.mocked(api.enregistrerExercice).mock.calls[1][2];
    expect(envoye.niveaux.bases).toEqual(niveaux.bases);
    expect(envoye.niveaux.approfondir.questions[0]).toEqual({
      ...niveaux.approfondir.questions[0], reponse: "3 A", confirmee: null, indices: ["Pensez à la règle"],
    });
  });

  it("laisse écrire l'exercice sans Eureka, et dit ce qui manque", async () => {
    render(<ExercicesClassePanel classe={{ nom: "6e A", nombre: 12 }} classeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Nouvel exercice" }));
    clic("L’écrire moi-même");
    fireEvent.change(screen.getByLabelText("La situation et toutes les données"), { target: { value: "Une pile" } });
    // Le champ reste ouvert pendant la saisie.
    expect(screen.getByLabelText("La situation et toutes les données")).toHaveValue("Une pile");
    fireEvent.change(screen.getByLabelText("Question 1"), { target: { value: "I ?" } });
    fireEvent.change(screen.getByLabelText("Corrigé, étape par étape"), { target: { value: "On divise" } });
    fireEvent.change(screen.getByLabelText("Résultat final"), { target: { value: "2 A" } });
    expect(screen.getByLabelText("Résultat final")).toHaveValue("2 A");
    expect(screen.getByText("À compléter : Consolider, Approfondir.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Garder en brouillon" })).toBeDisabled();
    expect(api.proposerExercice).not.toHaveBeenCalled();
  });

  it("montre qui a fait quel niveau", async () => {
    vi.mocked(api.fetchExercicesClasse).mockResolvedValue([resume({ publie_le: "2027-01-11T10:00:00Z", nb_faits: 1 })]);
    vi.mocked(api.fetchExerciceClasse).mockResolvedValue({
      id: "x1", matiere_id: "m1", matiere: "PCT", titre: "Loi d'Ohm", publie_le: "2027-01-11T10:00:00Z", modifiable: true, niveaux,
      eleves: [
        { eleve_id: "e1", nom: "AGBO", prenom: "Ama", bilans: { bases: "reussi", consolider: "a_refaire" } },
        { eleve_id: "e2", nom: "ZINSOU", prenom: "Koffi", bilans: {} },
      ],
    });
    render(<ExercicesClassePanel classe={{ nom: "6e A", nombre: 12 }} classeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Voir le travail des élèves : Loi d'Ohm" }));
    expect(await screen.findByText("Pas encore fait : Koffi ZINSOU")).toBeInTheDocument();
    expect(screen.getAllByText("Ama AGBO")).toHaveLength(2);
    expect(screen.getByText("Personne pour l’instant.")).toBeInTheDocument();
  });
});

describe("Exercices de l'élève", () => {
  const mien: api.MonExercice = { id: "x1", matiere: "PCT", titre: "Loi d'Ohm", publie_le: "2027-01-11T10:00:00Z", bilans: {} };

  it("conseille un niveau, laisse le choix, puis propose la suite", async () => {
    vi.mocked(api.fetchMesExercices).mockResolvedValue([mien]);
    vi.mocked(api.ouvrirExercice).mockResolvedValue({
      ...mien, niveaux, conseil: "consolider", raison: "Votre moyenne dans cette matière : 12.",
    });
    vi.mocked(api.noterMonExercice).mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue(undefined);
    render(<MesExercices />);
    fireEvent.click(await screen.findByRole("button", { name: "Commencer Loi d'Ohm" }));
    expect(await screen.findByRole("button", { name: /Consolider/ })).toHaveTextContent("Conseillé pour vous");
    expect(screen.getByText("Votre moyenne dans cette matière : 12.")).toBeInTheDocument();
    clic(/Consolider/);
    expect(screen.getByText("Situation consolider")).toBeInTheDocument();
    // Ni indice ni corrigé avant de les demander.
    expect(screen.queryByText("Pensez à la règle")).not.toBeInTheDocument();
    expect(screen.queryByText("On divise.")).not.toBeInTheDocument();
    clic("Voir l’indice 1 de la question 1");
    expect(screen.getByText("Pensez à la règle")).toBeInTheDocument();
    clic("Réussi");
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    clic("Réussi");
    fireEvent.click(await screen.findByRole("button", { name: "Essayer aussi : Approfondir" }));
    expect(api.noterMonExercice).toHaveBeenLastCalledWith("x1", "consolider", "reussi");
    expect(screen.getByText("Situation approfondir")).toBeInTheDocument();
    expect(screen.queryByText("Pensez à la règle")).not.toBeInTheDocument();
    clic("Changer de niveau");
    expect(within(screen.getByRole("button", { name: /Consolider/ })).getByText("Réussi")).toBeInTheDocument();
    clic("Tous les exercices");
    expect(screen.getByRole("button", { name: "Continuer Loi d'Ohm" })).toBeInTheDocument();
  });

  it("disparaît sans exercice", async () => {
    vi.mocked(api.fetchMesExercices).mockResolvedValue([]);
    const { container } = render(<MesExercices />);
    await vi.waitFor(() => expect(api.fetchMesExercices).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
