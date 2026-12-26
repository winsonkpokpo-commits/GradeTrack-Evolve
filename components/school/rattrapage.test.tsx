import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MesRattrapages } from "@/components/school/mes-rattrapages";
import { RattrapagePanel } from "@/components/school/rattrapage-panel";
import type { QuizDetail } from "@/lib/api/quiz-classe";
import * as api from "@/lib/api/rattrapage";

vi.mock("@/lib/api/rattrapage");

const etape = (id: string, plus: Partial<api.Etape> = {}): api.Etape => ({
  question_id: id, rappel: `Idée ${id}`, exemple: `Exemple ${id}`, enonce: `Nouvelle ${id} ?`, choix: ["bon", "mauvais", "pire"], bonne: 1,
  explication: `Parce que ${id}`, confirmee: true, ...plus,
});
const quiz = (justes: number): QuizDetail => ({
  id: "q1", matiere_id: "m1", matiere: "Maths", titre: "Fractions", publie_le: "2027-01-11T10:00:00Z", modifiable: true, eleves: [],
  questions: [{ id: "a", enonce: "Ratée ?", choix: ["x", "y"], bonne: 1, explication: null, nb_reponses: 4, repartition: [justes, 4 - justes] }],
});
const clic = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(cleanup);

describe("Rattrapage du professeur", () => {
  it("prépare, laisse corriger, puis envoie", async () => {
    vi.mocked(api.fetchRattrapage).mockResolvedValueOnce(null).mockResolvedValue({
      etapes: [etape("a")], publie_le: "2027-01-12T10:00:00Z", modifiable: true,
      eleves: [
        { eleve_id: "e1", nom: "AGBO", prenom: "Ama", a_reprendre: 1, bonnes: 1, total: 1 },
        { eleve_id: "e2", nom: "ZINSOU", prenom: "Koffi", a_reprendre: 1, bonnes: null, total: null },
      ],
    });
    vi.mocked(api.proposerRattrapage).mockResolvedValue({ etapes: [etape("a", { confirmee: false }), etape("b")], restantes: 5 });
    render(<RattrapagePanel classeId="c1" quiz={quiz(1)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Préparer la séance" }));
    expect(await screen.findByText(/n’a pas retrouvé ce résultat/)).toBeInTheDocument();
    expect(screen.getByText(/Ratée ?\?/)).toBeInTheDocument();
    clic("Retirer l’étape 2");
    clic("Corriger l’étape 1");
    fireEvent.change(screen.getByLabelText("Choix 2"), { target: { value: " BON" } });
    // Deux choix pareils : rien ne part.
    expect(screen.getByRole("button", { name: "Envoyer aux élèves concernés" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Choix 2"), { target: { value: "autre" } });
    fireEvent.click(screen.getByRole("radio", { name: "La bonne réponse est le choix 2" }));
    clic("Terminé");
    expect(screen.queryByText(/n’a pas retrouvé/)).not.toBeInTheDocument();
    clic("Envoyer aux élèves concernés");
    expect(await screen.findByText("Pas encore fait : Koffi ZINSOU")).toBeInTheDocument();
    expect(api.enregistrerRattrapage).toHaveBeenCalledWith("q1", [
      etape("a", { choix: ["bon", "autre", "pire"], bonne: 2, confirmee: null }),
    ]);
    expect(api.envoyerRattrapage).toHaveBeenCalledWith("q1");
    expect(screen.queryByRole("button", { name: /Corriger/ })).not.toBeInTheDocument();
  });

  it("garde la proposition à l'écran après une coupure", async () => {
    vi.mocked(api.fetchRattrapage).mockResolvedValue(null);
    vi.mocked(api.proposerRattrapage).mockResolvedValue({ etapes: [etape("a")], restantes: 5 });
    vi.mocked(api.enregistrerRattrapage).mockRejectedValue(new Error("Coupure"));
    render(<RattrapagePanel classeId="c1" quiz={quiz(1)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Préparer la séance" }));
    fireEvent.click(await screen.findByRole("button", { name: "Garder en brouillon" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    expect(screen.getByText("Idée a")).toBeInTheDocument();
  });

  it("ne propose rien quand la classe a compris", async () => {
    vi.mocked(api.fetchRattrapage).mockResolvedValue(null);
    const { container } = render(<RattrapagePanel classeId="c1" quiz={quiz(3)} />);
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});

describe("Rattrapage de l'élève", () => {
  it("corrige tout de suite, laisse réessayer et rend le premier essai", async () => {
    vi.mocked(api.fetchMesRattrapages).mockResolvedValue([
      { id: "r1", matiere: "Maths", titre: "Fractions", nb_etapes: 2, bonnes: null, total: null },
    ]);
    vi.mocked(api.ouvrirRattrapage).mockResolvedValue({ id: "r1", matiere: "Maths", titre: "Fractions", etapes: [etape("a"), etape("b")] });
    vi.mocked(api.rendreRattrapage).mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue({ bonnes: 1, total: 2 });
    render(<MesRattrapages />);
    fireEvent.click(await screen.findByRole("button", { name: "Commencer Fractions" }));
    expect(await screen.findByRole("heading", { name: "Étape 1 sur 2" })).toHaveFocus();
    expect(screen.queryByText("Parce que a")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continuer" })).not.toBeInTheDocument();
    clic("mauvais");
    expect(screen.getByText(/Pas encore/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /mauvais/ })).toBeDisabled();
    clic("bon");
    expect(screen.getByText("Parce que a")).toBeInTheDocument();
    clic("Continuer");
    expect(screen.getByRole("heading", { name: "Étape 2 sur 2" })).toHaveFocus();
    clic("bon");
    expect(screen.getByText("Juste, du premier coup !")).toBeInTheDocument();
    clic("Terminer");
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    clic("Terminer");
    expect(await screen.findByText("Séance terminée : 1 sur 2 du premier coup.")).toBeInTheDocument();
    expect(api.rendreRattrapage).toHaveBeenLastCalledWith("r1", [
      { question_id: "a", choix: 2 },
      { question_id: "b", choix: 1 },
    ]);
    expect(screen.getByRole("button", { name: "Refaire Fractions" })).toBeInTheDocument();
  });
});
