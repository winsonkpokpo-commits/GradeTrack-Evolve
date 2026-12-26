import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ExercicesPanel } from "@/components/carnet/exercices-panel";
import { lirePhoto, type SourceCarnet } from "@/lib/api/carnets";
import {
  corrigerExercice,
  creerExercices,
  fetchExercices,
  noterExercice,
  supprimerExercice,
  type Exercice,
} from "@/lib/api/etude";

vi.mock("@/lib/documents/photo", () => ({ preparerPhoto: vi.fn((f: File) => Promise.resolve(f)) }));
vi.mock("@/lib/api/carnets", () => ({ lirePhoto: vi.fn() }));
vi.mock("@/lib/api/etude", () => ({
  corrigerExercice: vi.fn(),
  creerExercices: vi.fn(),
  fetchExercices: vi.fn(),
  noterExercice: vi.fn(),
  supprimerExercice: vi.fn(),
}));

const source = (id: string, titre: string, nb = 80): SourceCarnet => ({
  id, carnet_id: "c1", type: "texte", titre, url: null, nb_caracteres: nb, created_at: null,
});
const exercice = (id: string, titre: string, autres: Partial<Exercice> = {}): Exercice => ({
  id, source_id: "s1", niveau: "bases", titre, enonce: "Un circuit de 6 V.", bilan: null, created_at: null,
  questions: [
    { enonce: "Calculez I.", indices: ["Pensez à la loi d'Ohm", "I = U / R"], corrige: "On divise.", reponse: "2 A", passage_id: "p1" },
    { enonce: "Que devient I si R double ?", indices: [], corrige: "I est divisée par deux.", reponse: "1 A", passage_id: null },
  ],
  ...autres,
});

const onPassage = vi.fn();
const onAjouter = vi.fn();
const afficher = (sources = [source("s1", "Ohm")]) =>
  render(<ExercicesPanel carnetId="c1" onAjouter={onAjouter} onPassage={onPassage} sources={sources} />);
const cliquer = (nom: string | RegExp) => fireEvent.click(screen.getByRole("button", { name: nom }));

describe("ExercicesPanel", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchExercices).mockResolvedValue([exercice("e1", "Le circuit")]);
    vi.mocked(noterExercice).mockImplementation((id, bilan) => Promise.resolve(exercice(id, "Le circuit", { bilan })));
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
  });

  it("ouvre les indices un par un, puis le corrigé", async () => {
    afficher();
    fireEvent.click(await screen.findByRole("button", { name: /Le circuit.*2 questions/ }));
    expect(document.activeElement?.textContent).toBe("Le circuit");
    expect(screen.queryByText("Pensez à la loi d'Ohm")).toBeNull();
    cliquer("Voir l’indice 1 de la question 1");
    expect(screen.getByText("Pensez à la loi d'Ohm")).toBeTruthy();
    expect(screen.queryByText("I = U / R")).toBeNull();
    cliquer("Voir l’indice 2 de la question 1");
    expect(screen.getByText("I = U / R")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /indice/ })).toBeNull();
    expect(screen.queryByText("On divise.")).toBeNull();
    cliquer("Voir le corrigé de la question 1");
    expect(screen.getByText("On divise.")).toBeTruthy();
    expect(screen.queryByText("I est divisée par deux.")).toBeNull();
    cliquer("Voir le cours de la question 1");
    expect(onPassage).toHaveBeenCalledWith("s1", "p1");
  });

  it("note l'exercice et le recommence sans appel à l'IA", async () => {
    afficher();
    fireEvent.click(await screen.findByRole("button", { name: /Le circuit.*questions/ }));
    cliquer("Voir le corrigé de la question 1");
    cliquer("Réussi");
    await waitFor(() => expect(screen.getByRole("button", { name: "Réussi" }).getAttribute("aria-pressed")).toBe("true"));
    cliquer("Recommencer à zéro");
    expect(screen.queryByText("On divise.")).toBeNull();
    cliquer("Tous les exercices");
    expect(within(screen.getByRole("listitem")).getByText("Réussi")).toBeTruthy();
    expect(creerExercices).not.toHaveBeenCalled();
    expect(corrigerExercice).not.toHaveBeenCalled();
  });

  it("corrige une réponse photographiée, relue par l'élève", async () => {
    vi.mocked(lirePhoto).mockResolvedValue({ titre: "", texte: "I = 3 A", utilisations_restantes: 9 });
    vi.mocked(corrigerExercice).mockResolvedValue({
      questions: [{ verdict: "juste", remarque: "Bonne méthode." }, { verdict: "absente", remarque: "" }],
      bilan: "a_refaire",
      utilisations_restantes: 8,
    });
    afficher();
    fireEvent.click(await screen.findByRole("button", { name: /Le circuit.*questions/ }));
    cliquer("Montrer ma réponse");
    expect(screen.getByRole("button", { name: "Corriger ma réponse" })).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByLabelText("Choisir des photos"), { target: { files: [new File(["x"], "p.jpg", { type: "image/jpeg" })] } });
    fireEvent.change(await screen.findByLabelText("Texte de la page 1"), { target: { value: "I = 2 A" } });
    cliquer("Corriger ma réponse");
    const titre = await screen.findByRole("heading", { name: "1 sur 2 juste" });
    // Le focus arrive juste après l’affichage.
    await waitFor(() => expect(document.activeElement).toBe(titre));
    expect(corrigerExercice).toHaveBeenCalledWith("e1", "I = 2 A");
    expect(screen.getByText("Bonne méthode.")).toBeTruthy();
    expect(screen.getByText("Pas de réponse")).toBeTruthy();
    expect(screen.getByRole("button", { name: "À refaire" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("garde la réponse écrite si la correction échoue", async () => {
    vi.mocked(corrigerExercice).mockRejectedValue(new Error("Eureka n'a pas su corriger cette réponse."));
    afficher();
    fireEvent.click(await screen.findByRole("button", { name: /Le circuit.*questions/ }));
    cliquer("Montrer ma réponse");
    fireEvent.change(screen.getByLabelText("Ou écrivez votre réponse"), { target: { value: "2 A" } });
    cliquer("Corriger ma réponse");
    expect((await screen.findByRole("alert")).textContent).toContain("n'a pas su corriger");
    expect(screen.getByLabelText("Ou écrivez votre réponse")).toHaveProperty("value", "2 A");
  });

  it("crée pour le cours choisi, montre l'échec et supprime après confirmation", async () => {
    vi.mocked(creerExercices)
      .mockRejectedValueOnce(new Error("Il n'est donc pas proposé."))
      .mockResolvedValueOnce({ exercices: [exercice("e2", "Les volumes", { source_id: "s2" })] });
    afficher([source("s1", "Ohm"), source("s2", "Volumes"), source("s3", "Lien", 0)]);
    await screen.findByText("Le circuit");
    expect(screen.queryByRole("button", { name: "Lien" })).toBeNull();
    cliquer("Volumes");
    expect(screen.queryByText("Le circuit")).toBeNull();
    cliquer("Créer des exercices");
    expect((await screen.findByRole("alert")).textContent).toContain("pas proposé");
    cliquer("Créer des exercices");
    expect(await screen.findByText("Les volumes")).toBeTruthy();
    expect(creerExercices).toHaveBeenLastCalledWith("c1", "s2");
    expect(screen.queryByRole("alert")).toBeNull();

    vi.mocked(supprimerExercice).mockResolvedValue(undefined);
    cliquer("Supprimer l’exercice Les volumes");
    expect(supprimerExercice).not.toHaveBeenCalled();
    cliquer("Confirmer");
    await waitFor(() => expect(screen.queryByText("Les volumes")).toBeNull());
    expect(supprimerExercice).toHaveBeenCalledWith("e2");
  });

  it("invite à ajouter un cours quand il n'y en a pas", async () => {
    afficher([]);
    cliquer("Ajouter un cours");
    expect(onAjouter).toHaveBeenCalled();
    await waitFor(() => expect(fetchExercices).toHaveBeenCalled());
  });
});
