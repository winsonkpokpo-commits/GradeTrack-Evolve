import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QuizPanel } from "@/components/carnet/quiz-panel";
import {
  corrigerQuiz,
  creerQuestion,
  expliquerErreur,
  fetchQuestions,
  fetchQuiz,
  fetchTentatives,
  lancerEntrainement,
  supprimerQuestion,
  type Question,
  type ResultatQuiz,
} from "@/lib/api/etude";

vi.mock("@/lib/api/etude", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/api/etude")>();
  return {
    segmentsReponse: original.segmentsReponse,
    corrigerQuiz: vi.fn(),
    creerQuestion: vi.fn(),
    expliquerErreur: vi.fn(),
    fetchQuestions: vi.fn(),
    fetchQuiz: vi.fn(),
    fetchTentatives: vi.fn(),
    lancerEntrainement: vi.fn(),
    supprimerQuestion: vi.fn(),
  };
});

const RATEE: ResultatQuiz = {
  nb_questions: 1,
  nb_correctes: 0,
  corrections: [
    { question_id: "q2", correcte: false, reponse_donnee: "vrai", reponse_attendue: "faux", explication: null, passage_id: "p1" },
  ],
};

const QCM: Question = {
  id: "q1",
  carnet_id: "c1",
  type: "qcm",
  enonce: "Unité de la tension ?",
  choix: ["Volt", "Ampère", "Ohm"],
  reponses_acceptees: ["Volt"],
  explication: "U se mesure en volts.",
  passage_id: null,
};

describe("QuizPanel", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchTentatives).mockResolvedValue([]);
  });

  it("crée un QCM avec la bonne réponse cochée", async () => {
    vi.mocked(fetchQuestions).mockResolvedValue([]);
    vi.mocked(creerQuestion).mockResolvedValue(QCM);
    render(<QuizPanel carnetId="c1" />);

    expect((await screen.findByRole("button", { name: "Lancer le quiz" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Énoncé"), { target: { value: "Unité de la tension ?" } });
    fireEvent.change(screen.getByLabelText("Choix 1"), { target: { value: "Ampère" } });
    fireEvent.change(screen.getByLabelText("Choix 2"), { target: { value: "Volt" } });
    fireEvent.change(screen.getByLabelText("Choix 3"), { target: { value: "Ohm" } });
    fireEvent.click(screen.getByLabelText("Bonne réponse : choix 2"));
    fireEvent.change(screen.getByLabelText(/Explication/), { target: { value: "U se mesure en volts." } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter la question" }));

    expect(await screen.findByText("Unité de la tension ?", { selector: "p" })).toBeTruthy();
    expect(creerQuestion).toHaveBeenCalledWith("c1", {
      type: "qcm",
      enonce: "Unité de la tension ?",
      choix: ["Ampère", "Volt", "Ohm"],
      reponses_acceptees: ["Volt"],
      explication: "U se mesure en volts.",
    });
  });

  it("refuse un QCM sans bonne réponse remplie, et crée des réponses courtes", async () => {
    vi.mocked(fetchQuestions).mockResolvedValue([]);
    vi.mocked(creerQuestion).mockResolvedValue({ ...QCM, type: "reponse_courte", choix: [] });
    render(<QuizPanel carnetId="c1" />);
    await screen.findByRole("button", { name: "Lancer le quiz" });

    fireEvent.change(screen.getByLabelText("Énoncé"), { target: { value: "Q ?" } });
    fireEvent.change(screen.getByLabelText("Choix 2"), { target: { value: "B" } });
    fireEvent.change(screen.getByLabelText("Choix 3"), { target: { value: "C" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter la question" }));
    expect((await screen.findByRole("alert")).textContent).toContain("cochez la bonne réponse");
    expect(creerQuestion).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("Réponse courte"));
    fireEvent.change(screen.getByLabelText(/Réponses acceptées/), { target: { value: "volt\n V \n" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter la question" }));
    await vi.waitFor(() =>
      expect(creerQuestion).toHaveBeenCalledWith("c1", {
        type: "reponse_courte",
        enonce: "Q ?",
        choix: [],
        reponses_acceptees: ["volt", "V"],
        explication: null,
      }),
    );
  });

  it("fait passer le quiz et montre la correction avec l'explication", async () => {
    vi.mocked(fetchQuestions).mockResolvedValue([QCM]);
    vi.mocked(fetchTentatives).mockResolvedValue([{ id: "t0", nb_questions: 2, nb_correctes: 1, created_at: null }]);
    vi.mocked(fetchQuiz).mockResolvedValue([
      { id: "q1", type: "qcm", enonce: "Unité de la tension ?", choix: ["Volt", "Ampère", "Ohm"] },
      { id: "q2", type: "vrai_faux", enonce: "L’ohm mesure l’intensité.", choix: [] },
    ]);
    vi.mocked(corrigerQuiz).mockResolvedValue({
      nb_questions: 2,
      nb_correctes: 1,
      corrections: [
        { question_id: "q1", correcte: true, reponse_donnee: "Volt", reponse_attendue: "Volt", explication: null, passage_id: null },
        {
          question_id: "q2",
          correcte: false,
          reponse_donnee: "vrai",
          reponse_attendue: "faux",
          explication: "L’ohm mesure la résistance.",
          passage_id: null,
        },
      ],
    });
    render(<QuizPanel carnetId="c1" />);

    expect(await screen.findByText("Derniers scores : 1/2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Lancer le quiz" }));
    const quiz = await screen.findByRole("form", { name: "Quiz" });
    fireEvent.click(within(quiz).getByLabelText("Volt"));
    fireEvent.click(within(quiz).getByLabelText("Vrai"));
    fireEvent.click(within(quiz).getByRole("button", { name: "Valider mes réponses" }));

    expect(await screen.findByText("Score : 1/2")).toBeTruthy();
    await vi.waitFor(() => expect(screen.getByRole("status").textContent).toContain("Score : 1/2."));
    expect(corrigerQuiz).toHaveBeenCalledWith("c1", [
      { question_id: "q1", reponse: "Volt" },
      { question_id: "q2", reponse: "vrai" },
    ]);
    expect(screen.getByText("Réponse attendue : faux")).toBeTruthy();
    expect(screen.getByText("L’ohm mesure la résistance.")).toBeTruthy();
    expect(screen.getByText("Bonne réponse")).toBeTruthy();
  });

  it("annonce les questions ratées ajoutées aux fiches", async () => {
    vi.mocked(fetchQuestions).mockResolvedValue([QCM]);
    vi.mocked(fetchQuiz).mockResolvedValue([
      { id: "q2", type: "vrai_faux", enonce: "L’ohm mesure l’intensité.", choix: [] },
    ]);
    vi.mocked(corrigerQuiz).mockResolvedValue({
      nb_questions: 1,
      nb_correctes: 0,
      corrections: [
        { question_id: "q2", correcte: false, reponse_donnee: "vrai", reponse_attendue: "faux", explication: null, passage_id: null },
      ],
      fiches_creees: 1,
    });
    render(<QuizPanel carnetId="c1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Lancer le quiz" }));
    const quiz = await screen.findByRole("form", { name: "Quiz" });
    fireEvent.click(within(quiz).getByLabelText("Vrai"));
    fireEvent.click(within(quiz).getByRole("button", { name: "Valider mes réponses" }));

    const statut = await screen.findByRole("status");
    await vi.waitFor(() => expect(statut.textContent).toContain("Score : 0/1"));
    expect(statut.textContent).toContain("1 question ratée a été ajoutée à vos fiches à réviser.");
  });

  it("explique une erreur à partir du cours, avec ses sources", async () => {
    vi.mocked(fetchQuestions).mockResolvedValue([QCM]);
    vi.mocked(fetchQuiz).mockResolvedValue([{ id: "q2", type: "vrai_faux", enonce: "L’ohm mesure l’intensité.", choix: [] }]);
    vi.mocked(corrigerQuiz).mockResolvedValue(RATEE);
    vi.mocked(expliquerErreur).mockResolvedValue({
      trouve: true,
      reponse: "L’ohm est l’unité de la résistance [1].",
      citations: [{ numero: 1, passage_id: "p1", source_id: "s1", source_titre: "Électricité", ordre: 2 }],
      utilisations_restantes: 12,
    });
    const onCitation = vi.fn();
    render(<QuizPanel carnetId="c1" onCitation={onCitation} />);

    fireEvent.click(await screen.findByRole("button", { name: "Lancer le quiz" }));
    const quiz = await screen.findByRole("form", { name: "Quiz" });
    fireEvent.click(within(quiz).getByLabelText("Vrai"));
    fireEvent.click(within(quiz).getByRole("button", { name: "Valider mes réponses" }));
    fireEvent.click(await screen.findByRole("button", { name: "Comprendre mon erreur à la question 1" }));

    expect(await screen.findByText("L’ohm est l’unité de la résistance")).toBeTruthy();
    expect(expliquerErreur).toHaveBeenCalledWith("c1", "q2", "vrai");
    await vi.waitFor(() => expect(screen.getByRole("status").textContent).toBe("Explication prête."));
    fireEvent.click(screen.getByRole("button", { name: "Source 1 : Électricité, passage 2" }));
    expect(onCitation).toHaveBeenCalledWith(expect.objectContaining({ passage_id: "p1" }));
    // Le quiz corrigé reste affiché : l'élève peut comprendre ses autres erreurs.
    expect(screen.getByText("Réponse attendue : faux")).toBeTruthy();
  });

  it("propose de réessayer quand l’explication échoue", async () => {
    vi.mocked(fetchQuestions).mockResolvedValue([QCM]);
    vi.mocked(fetchQuiz).mockResolvedValue([{ id: "q2", type: "vrai_faux", enonce: "L’ohm mesure l’intensité.", choix: [] }]);
    vi.mocked(corrigerQuiz).mockResolvedValue(RATEE);
    vi.mocked(expliquerErreur).mockRejectedValue(new Error("Vous avez utilisé vos 20 demandes du jour à Eureka."));
    render(<QuizPanel carnetId="c1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Lancer le quiz" }));
    fireEvent.click(within(await screen.findByRole("form", { name: "Quiz" })).getByRole("button", { name: "Valider mes réponses" }));
    fireEvent.click(await screen.findByRole("button", { name: "Comprendre mon erreur à la question 1" }));

    expect(await screen.findByText("Vous avez utilisé vos 20 demandes du jour à Eureka.", { selector: "p.mt-1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Comprendre mon erreur à la question 1" }).textContent).toContain(
      "Réessayer l’explication",
    );
  });

  it("lance un entraînement ciblé sur les questions ratées", async () => {
    vi.mocked(fetchQuestions).mockResolvedValue([QCM]);
    vi.mocked(fetchQuiz).mockResolvedValue([{ id: "q2", type: "vrai_faux", enonce: "L’ohm mesure l’intensité.", choix: [] }]);
    vi.mocked(corrigerQuiz).mockResolvedValue(RATEE);
    vi.mocked(lancerEntrainement).mockResolvedValue({
      questions: [{ id: "n1", type: "reponse_courte", enonce: "Quelle grandeur l’ohm mesure-t-il ?", choix: [] }],
      utilisations_restantes: 11,
    });
    render(<QuizPanel carnetId="c1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Lancer le quiz" }));
    fireEvent.click(within(await screen.findByRole("form", { name: "Quiz" })).getByRole("button", { name: "Valider mes réponses" }));
    fireEvent.click(await screen.findByRole("button", { name: "M’entraîner sur mes erreurs avec Eureka" }));

    const entrainement = await screen.findByRole("form", { name: "Entraînement ciblé" });
    expect(lancerEntrainement).toHaveBeenCalledWith("c1", ["q2"]);
    expect(within(entrainement).getByText("1. Quelle grandeur l’ohm mesure-t-il ?")).toBeTruthy();
    // Les questions imposées ne rechargent pas tout le quiz.
    expect(fetchQuiz).toHaveBeenCalledTimes(1);
  });

  it("démarre l’entraînement préparé depuis les points faibles", async () => {
    vi.mocked(fetchQuestions).mockResolvedValue([QCM]);
    const { rerender } = render(<QuizPanel carnetId="c1" />);
    await screen.findByRole("button", { name: "Lancer le quiz" });

    rerender(
      <QuizPanel
        carnetId="c1"
        entrainement={{ cle: 1, questions: [{ id: "n1", type: "vrai_faux", enonce: "Le volt mesure la tension.", choix: [] }] }}
      />,
    );

    const entrainement = await screen.findByRole("form", { name: "Entraînement ciblé" });
    expect(within(entrainement).getByText("1. Le volt mesure la tension.")).toBeTruthy();
    expect(fetchQuiz).not.toHaveBeenCalled();
  });

  it("demande confirmation avant de supprimer une question", async () => {
    vi.mocked(fetchQuestions).mockResolvedValue([QCM]);
    vi.mocked(supprimerQuestion).mockResolvedValue(undefined);
    render(<QuizPanel carnetId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Supprimer la question Unité de la tension ?" }));
    expect(supprimerQuestion).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    expect(await screen.findByText(/Pas encore de question/)).toBeTruthy();
    expect(supprimerQuestion).toHaveBeenCalledWith("c1", "q1");
  });
});
