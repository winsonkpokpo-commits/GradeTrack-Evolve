import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ElevesASurveiller } from "@/components/school/eleves-a-surveiller";
import { MesQuiz } from "@/components/school/mes-quiz";
import { QuizClassePanel } from "@/components/school/quiz-classe-panel";
import * as cahier from "@/lib/api/cahier";
import * as api from "@/lib/api/quiz-classe";

vi.mock("@/lib/api/cahier");
vi.mock("@/lib/api/quiz-classe");

const COURS = "Pour additionner deux fractions, on les met au même dénominateur, puis on additionne les numérateurs.";
const question = (enonce: string): api.QuestionSaisie => ({ enonce, choix: ["1", "2"], bonne: 1, explication: null });
const resume = (plus: Partial<api.QuizResume> = {}): api.QuizResume => ({
  id: "q1", matiere_id: "m1", matiere: "Maths", titre: "Fractions", publie_le: null, modifiable: true, nb_questions: 2,
  nb_eleves: 4, nb_copies: 0, reussite: null, ...plus,
});
const clic = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(cahier.fetchCahier).mockResolvedValue({ matieres: [{ matiere_id: "m1", nom: "Maths" }], seances: [], documents: [] });
});
afterEach(cleanup);

describe("Quiz du professeur", () => {
  it("propose, laisse corriger, puis envoie sans créer de doublon après une coupure", async () => {
    vi.mocked(api.fetchQuizClasse).mockResolvedValue([]);
    vi.mocked(api.proposerQuestions).mockResolvedValue({ questions: [question("1/2 + 1/2 ?")], restantes: 9 });
    vi.mocked(api.enregistrerQuiz).mockResolvedValue({ id: "q1" });
    vi.mocked(api.envoyerQuiz).mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue(undefined);
    render(<QuizClassePanel classe={{ nom: "6e A", nombre: 12 }} classeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Nouveau quiz" }));
    expect(screen.getByRole("button", { name: "Proposer des questions" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Titre"), { target: { value: "Fractions" } });
    fireEvent.change(screen.getByLabelText(/Texte du cours/), { target: { value: COURS } });
    clic("Proposer des questions");
    expect(await screen.findByText(/Relisez-les/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Question 1 : la bonne réponse est le choix 2" }));
    clic("Envoyer en 6e A");
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    clic("Envoyer en 6e A");
    expect(await screen.findByText(/Quiz envoyé/)).toBeInTheDocument();
    expect(vi.mocked(api.enregistrerQuiz).mock.calls.map((c) => c[1])).toEqual([null, "q1"]);
    expect(api.enregistrerQuiz).toHaveBeenLastCalledWith("c1", "q1", {
      matiere_id: "m1", titre: "Fractions", questions: [{ ...question("1/2 + 1/2 ?"), bonne: 2 }],
    });
  });

  it("garde la bonne réponse quand on retire un autre choix, et refuse deux choix égaux", async () => {
    vi.mocked(api.fetchQuizClasse).mockResolvedValue([]);
    render(<QuizClassePanel classe={{ nom: "6e A", nombre: 12 }} classeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Nouveau quiz" }));
    fireEvent.change(screen.getByLabelText("Titre"), { target: { value: "Q" } });
    clic("Écrire une question");
    fireEvent.change(screen.getByLabelText("Énoncé de la question 1"), { target: { value: "?" } });
    ["a", "b", "B"].forEach((value, i) => fireEvent.change(screen.getByLabelText(`Question 1, choix ${i + 1}`), { target: { value } }));
    fireEvent.click(screen.getByRole("radio", { name: /choix 3/ }));
    expect(screen.getByRole("button", { name: "Garder en brouillon" })).toBeDisabled();
    clic("Question 1 : retirer le choix 2");
    expect(screen.getByRole("radio", { name: /choix 2/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Garder en brouillon" })).toBeEnabled();
  });

  it("montre d'abord la question la plus ratée et l'erreur fréquente", async () => {
    vi.mocked(api.fetchQuizClasse).mockResolvedValue([resume({ publie_le: "2027-01-11T10:00:00Z", nb_copies: 4, reussite: 60 })]);
    vi.mocked(api.fetchQuiz).mockResolvedValue({
      id: "q1", matiere_id: "m1", matiere: "Maths", titre: "Fractions", publie_le: "2027-01-11T10:00:00Z", modifiable: true,
      questions: [
        { ...question("Facile"), id: "a", nb_reponses: 4, repartition: [4, 0] },
        { ...question("Difficile"), id: "b", nb_reponses: 4, repartition: [1, 3] },
      ],
      eleves: [{ eleve_id: "e1", nom: "AGBO", prenom: "Ama", bonnes: 1 }, { eleve_id: "e2", nom: "ZINSOU", prenom: "Koffi", bonnes: null }],
    });
    render(<QuizClassePanel classe={{ nom: "6e A", nombre: 12 }} classeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Voir les résultats : Fractions" }));
    const facile = await screen.findByText("Facile");
    expect(screen.getByText("Difficile").compareDocumentPosition(facile)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByText("À réexpliquer")).toBeInTheDocument();
    expect(screen.getByText("25 % juste")).toBeInTheDocument();
    expect(screen.getByText(/3 élèves/)).toHaveTextContent("Erreur la plus fréquente : 2");
    expect(screen.getByText("Pas encore répondu : Koffi ZINSOU")).toBeInTheDocument();
  });
});

describe("Quiz de l'élève", () => {
  const mien: api.MonQuiz = { id: "q1", matiere: "Maths", titre: "Fractions", publie_le: "2027-01-11T10:00:00Z", nb_questions: 2, bonnes: null };
  const copie: api.Copie = {
    id: "q1", matiere: "Maths", titre: "Fractions", bonnes: null,
    questions: ["a", "b"].map((id) => ({ id, enonce: `Question ${id}`, choix: ["Oui", "Non"], bonne: null, explication: null, reponse: null })),
  };
  it("répond question par question, garde ses réponses après une coupure, puis voit la correction", async () => {
    vi.mocked(api.fetchMesQuiz).mockResolvedValue([mien]);
    vi.mocked(api.ouvrirQuiz).mockResolvedValue(copie);
    vi.mocked(api.rendreQuiz).mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue({
      ...copie, bonnes: 1,
      questions: [{ ...copie.questions[0], bonne: 1, reponse: 1 }, { ...copie.questions[1], bonne: 1, reponse: 2, explication: "Relire le cours" }],
    });
    render(<MesQuiz />);
    fireEvent.click(await screen.findByRole("button", { name: "Commencer Fractions" }));
    fireEvent.click(await screen.findByRole("button", { name: "Oui" }));
    clic("Suivante");
    expect(screen.getByRole("heading", { name: "Question b" })).toHaveFocus();
    clic("Non");
    clic("Voir mon résultat");
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    clic("Voir mon résultat");
    expect(await screen.findByRole("heading", { name: "1 sur 2" })).toBeInTheDocument();
    expect(screen.getByText("Relire le cours")).toBeInTheDocument();
    expect(api.rendreQuiz).toHaveBeenLastCalledWith("q1", [{ question_id: "a", choix: 1 }, { question_id: "b", choix: 2 }]);
    clic("Retour aux quiz");
    expect(screen.getByRole("button", { name: "Revoir Fractions" })).toBeInTheDocument();
  });

  it("le parent voit le score sans pouvoir ouvrir ; rien sans quiz", async () => {
    vi.mocked(api.fetchMesQuiz).mockResolvedValue([{ ...mien, bonnes: 2 }]);
    render(<MesQuiz eleveId="e1" />);
    expect(await screen.findByText("2 sur 2")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    vi.mocked(api.fetchMesQuiz).mockResolvedValue([]);
    const { container } = render(<MesQuiz />);
    await waitFor(() => expect(api.fetchMesQuiz).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Élèves à surveiller", () => {
  it("dit pourquoi, en mots simples", async () => {
    vi.mocked(api.fetchASurveiller).mockResolvedValue([
      {
        eleve_id: "e1", nom: "agbo", prenom: "Ama", classe_id: "c1", classe: "6e A", urgent: true, moyenne: 8.4,
        baisses: [{ matiere: "Maths", avant: 14.5, apres: 8.5 }], faibles: [{ matiere: "SVT", moyenne: 6 }], absences: 3,
        non_justifiees: 1, evaluations_manquees: 1,
        notes: [{ jour: "2027-01-01", matiere: "Maths", valeur: 14.5 }, { jour: "2027-01-10", matiere: "Maths", valeur: 8.5 }],
      },
    ]);
    render(<ElevesASurveiller classeId="c1" />);
    expect(await screen.findByText("À voir vite")).toBeInTheDocument();
    expect(screen.getByText(/^Maths : de/)).toHaveTextContent("Maths : de 14,5 à 8,5 de moyenne");
    expect(screen.getByText(/surtout SVT/)).toHaveTextContent("8,4/20");
    expect(screen.getByText(/cours manqués/)).toHaveTextContent("3 cours manqués en 30 jours, dont 1 non justifié");
    expect(screen.queryByText(/évaluations manquées/)).toBeNull();
    expect(screen.getByRole("img", { name: /Maths 14,5, Maths 8,5/ })).toBeInTheDocument();
  });

  it("rassure quand il n'y a rien", async () => {
    vi.mocked(api.fetchASurveiller).mockResolvedValue([]);
    render(<ElevesASurveiller etablissement={{ id: "ec1", nom: "École Test" }} />);
    expect(await screen.findByText(/Aucun signal/)).toBeInTheDocument();
    expect(api.fetchASurveiller).toHaveBeenCalledWith({ etablissementId: "ec1" });
  });
});
