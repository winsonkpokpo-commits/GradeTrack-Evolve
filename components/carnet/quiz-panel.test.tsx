import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QuizPanel } from "@/components/carnet/quiz-panel";
import {
  corrigerQuiz,
  creerQuestion,
  fetchQuestions,
  fetchQuiz,
  fetchTentatives,
  supprimerQuestion,
  type Question,
} from "@/lib/api/etude";

vi.mock("@/lib/api/etude", () => ({
  corrigerQuiz: vi.fn(),
  creerQuestion: vi.fn(),
  fetchQuestions: vi.fn(),
  fetchQuiz: vi.fn(),
  fetchTentatives: vi.fn(),
  supprimerQuestion: vi.fn(),
}));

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

    expect((await screen.findByText("Score : 1/2")).getAttribute("role")).toBe("status");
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
