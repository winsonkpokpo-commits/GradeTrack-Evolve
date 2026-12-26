import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode } from "react";

import { garderPdf, oublierPdf } from "@/lib/documents/appareil";

import { CarnetWorkspace } from "@/components/carnet/carnet-workspace";
import {
  ajouterLien,
  ajouterPdf,
  ajouterTexte,
  fetchCarnet,
  fetchSource,
  lirePageDuLien,
  lirePhoto,
  rechercherCarnet,
  supprimerCarnet,
  supprimerSource,
  type CarnetDetail,
} from "@/lib/api/carnets";
import {
  demanderAuCarnet,
  fetchFiches,
  fetchCartes,
  fetchGuides,
  fetchPointsFaibles,
  fetchQuestions,
  fetchTentatives,
  genererDepuisSource,
  genererCarte,
  genererGuide,
  lancerEntrainement,
  type GuideCours,
} from "@/lib/api/etude";

vi.mock("@/lib/documents/photo", () => ({ preparerPhoto: vi.fn((f: File) => Promise.resolve(f)) }));
vi.mock("@/lib/documents/appareil", () => ({ garderPdf: vi.fn(), lirePdf: vi.fn(), oublierPdf: vi.fn() }));
const mocks = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/api/carnets", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/api/carnets")>();
  return {
    segmentsExtrait: original.segmentsExtrait,
    ajouterLien: vi.fn(),
    ajouterPdf: vi.fn(),
    ajouterTexte: vi.fn(),
    fetchCarnet: vi.fn(),
    fetchNiveau: vi.fn(() => Promise.reject(new Error("absent"))),
    fetchSource: vi.fn(),
    lirePageDuLien: vi.fn(),
    lirePhoto: vi.fn(),
    rechercherCarnet: vi.fn(),
    supprimerCarnet: vi.fn(),
    supprimerSource: vi.fn(),
  };
});

vi.mock("@/lib/api/notes", () => ({
  fetchMatieres: vi.fn(() => Promise.resolve([{ id: "m1", nom: "Physique-Chimie", code: "PHC" }])),
}));
vi.mock("@/lib/api/ressources", () => ({
  fetchRessources: vi.fn(() =>
    Promise.resolve(
      [["Dictées", "FRA"], ["PhET", "PHC"]].map(([titre, code]) => ({
        id: titre, titre, url: `https://example.org/${code}`, categorie: null, description: "Simulations.",
        matiere_id: null, tags: [], matieres: [code], niveaux: [], feedback_utile: null,
      })),
    ),
  ),
}));

vi.mock("@/lib/api/etude", () => ({
  creerFiche: vi.fn(),
  fetchFiches: vi.fn(),
  fetchPointsFaibles: vi.fn(() => Promise.resolve([])),
  supprimerFiche: vi.fn(),
  fetchRevisions: vi.fn(),
  reviserFiche: vi.fn(),
  corrigerQuiz: vi.fn(),
  creerQuestion: vi.fn(),
  fetchQuestions: vi.fn(),
  fetchQuiz: vi.fn(),
  fetchTentatives: vi.fn(),
  supprimerQuestion: vi.fn(),
  genererDepuisSource: vi.fn(),
  fetchCartes: vi.fn(),
  fetchLecons: vi.fn(() => Promise.resolve([])),
  genererLecon: vi.fn(),
  noterLecon: vi.fn(),
  genererCarte: vi.fn(),
  fetchGuides: vi.fn(),
  genererGuide: vi.fn(),
  demanderAuCarnet: vi.fn(),
  expliquerErreur: vi.fn(),
  lancerEntrainement: vi.fn(),
  fetchExercices: vi.fn(() => Promise.resolve([])),
  segmentsReponse: (texte: string) => [{ texte }],
}));

const SOURCE = {
  id: "s1",
  carnet_id: "c1",
  type: "texte" as const,
  titre: "Cours du 12 novembre",
  url: null,
  nb_caracteres: 80,
  created_at: null,
};

const CARNET: CarnetDetail = {
  id: "c1",
  titre: "PCT — électricité",
  matiere_id: null,
  description: null,
  nb_sources: 1,
  created_at: null,
  updated_at: null,
  sources: [SOURCE],
};

const GUIDE: GuideCours = {
  source_id: "s1",
  resume: "La loi d'Ohm relie U, R et I.",
  points: [{ texte: "U = R × I", passage_id: "p1" }, { texte: "Sans passage", passage_id: null }],
  termes: [{ terme: "Volt", definition: "Unité de la tension.", passage_id: null }],
  questions: ["Que veut dire R ?"],
  partiel: false,
};

describe("CarnetWorkspace", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(garderPdf).mockResolvedValue(undefined);
    vi.mocked(oublierPdf).mockResolvedValue(undefined);
    vi.mocked(fetchCarnet).mockResolvedValue(CARNET);
    vi.mocked(fetchGuides).mockResolvedValue([]);
    vi.mocked(fetchCartes).mockResolvedValue([]);
    vi.mocked(genererGuide).mockImplementation((_, id) => Promise.resolve({ ...GUIDE, source_id: id }));
    vi.mocked(genererDepuisSource).mockResolvedValue({ nb_fiches: 8, nb_questions: 4, generations_restantes: 9 });
    // Les onglets restent montés une fois ouverts : chaque test part de listes vides.
    vi.mocked(fetchFiches).mockResolvedValue([]);
    vi.mocked(fetchPointsFaibles).mockResolvedValue([]);
    vi.mocked(fetchQuestions).mockResolvedValue([]);
    vi.mocked(fetchTentatives).mockResolvedValue([]);
  });

  it("recherche, surligne les termes et ouvre le passage dans sa source", async () => {
    vi.mocked(rechercherCarnet).mockResolvedValue([
      {
        source_id: "s1",
        source_titre: "Cours du 12 novembre",
        source_type: "texte",
        passage_id: "p2",
        ordre: 2,
        extrait: "Les ⟦résistances⟧ en série s'additionnent.",
        rang: 0.6,
      },
    ]);
    vi.mocked(fetchSource).mockResolvedValue({
      ...SOURCE,
      passages: [
        { id: "p1", ordre: 1, texte: "La loi d'Ohm : U = R × I." },
        { id: "p2", ordre: 2, texte: "Les résistances en série s'additionnent." },
      ],
    });
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "resistance" } });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));

    const resultats = await screen.findByRole("region", { name: "Résultats de la recherche" });
    expect(within(resultats).getByText("résistances").tagName).toBe("MARK");
    expect(within(resultats).getByText("Cours du 12 novembre, passage 2")).toBeTruthy();

    fireEvent.click(within(resultats).getByRole("button", { name: "Voir le passage dans sa source" }));
    const lecture = await screen.findByRole("region", { name: "Lecture : Cours du 12 novembre" });
    const passages = within(lecture).getAllByRole("listitem");
    expect(passages[1]).toHaveAttribute("aria-current", "true");
    expect(passages[0]).not.toHaveAttribute("aria-current");
    expect(rechercherCarnet).toHaveBeenCalledWith("c1", "resistance");
  });

  it("descend jusqu'au texte quand on ouvre une source depuis la liste", async () => {
    const defiler = vi.fn();
    const origine = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = defiler;
    try {
      vi.mocked(fetchSource).mockResolvedValue({
        ...SOURCE,
        passages: [{ id: "p1", ordre: 1, texte: "La loi d'Ohm : U = R × I." }],
      });
      render(<CarnetWorkspace carnetId="c1" />);
      await screen.findByRole("heading", { name: "PCT — électricité" });
      fireEvent.click(screen.getByRole("button", { name: /^Cours du 12 novembre/ }));
      const lecture = await screen.findByRole("region", { name: "Lecture : Cours du 12 novembre" });
      await vi.waitFor(() => expect(defiler.mock.instances).toContain(lecture));
    } finally {
      Element.prototype.scrollIntoView = origine;
    }
  });

  it("dit clairement quand la recherche ne trouve rien", async () => {
    vi.mocked(rechercherCarnet).mockResolvedValue([]);
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "photosynthèse" } });
    fireEvent.click(screen.getByRole("button", { name: "Rechercher" }));

    expect(await screen.findByText("Aucun passage ne correspond à cette recherche.")).toBeTruthy();
  });

  it("ajoute un texte puis un PDF à la liste des sources", async () => {
    vi.mocked(ajouterTexte).mockResolvedValue({ ...SOURCE, id: "s2", titre: "Résumé" });
    vi.mocked(ajouterPdf).mockResolvedValue({ ...SOURCE, id: "s3", type: "pdf", titre: "chapitre-3" });
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });

    fireEvent.click(screen.getByRole("tab", { name: "Texte" }));
    fireEvent.change(screen.getByLabelText("Titre"), { target: { value: "Résumé" } });
    fireEvent.change(screen.getByLabelText("Contenu"), { target: { value: "U = R × I" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au carnet" }));
    expect(await screen.findByRole("button", { name: "Résumé (Texte)" })).toBeTruthy();
    expect(ajouterTexte).toHaveBeenCalledWith("c1", { titre: "Résumé", contenu: "U = R × I" });

    fireEvent.click(screen.getByRole("tab", { name: "PDF" }));
    const fichier = new File(["%PDF-1.4"], "chapitre-3.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("Fichier PDF (10 Mo au plus)"), { target: { files: [fichier] } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au carnet" }));
    expect(await screen.findByRole("button", { name: "chapitre-3 (PDF)" })).toBeTruthy();
    expect(ajouterPdf).toHaveBeenCalledWith("c1", fichier, "");
    expect(garderPdf).toHaveBeenCalledWith("s3", fichier);
    expect(screen.getByRole("heading", { name: "Sources (3)" })).toBeTruthy();
  });

  it("génère fiches et quiz par l'IA après l'ajout d'une source, sauf si l'élève décoche", async () => {
    vi.mocked(ajouterTexte).mockResolvedValue({ ...SOURCE, id: "s2", titre: "Résumé" });
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });

    const caseIa = screen.getByRole("checkbox", { name: /Laisser Eureka préparer l’essentiel, les fiches et le quiz/ });
    expect(caseIa).toBeChecked();
    fireEvent.click(screen.getByRole("tab", { name: "Texte" }));
    fireEvent.change(screen.getByLabelText("Titre"), { target: { value: "Résumé" } });
    fireEvent.change(screen.getByLabelText("Contenu"), { target: { value: "U = R × I" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au carnet" }));

    expect(
      (await screen.findByText(/L’essentiel de « Résumé » est prêt. 8 fiches et 4 questions/)).closest("[role=status]"),
    ).toBeTruthy();
    expect(genererDepuisSource).toHaveBeenCalledWith("c1", "s2");
    expect(genererGuide).toHaveBeenCalledWith("c1", "s2");
    fireEvent.click(screen.getByRole("button", { name: "Voir l’essentiel" }));
    expect(screen.getByRole("tab", { name: "L’essentiel" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "Résumé en bref" })).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Sources" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Laisser Eureka préparer/ }));
    fireEvent.click(screen.getByRole("tab", { name: "Texte" }));
    fireEvent.change(screen.getByLabelText("Titre"), { target: { value: "Résumé" } });
    fireEvent.change(screen.getByLabelText("Contenu"), { target: { value: "Encore" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au carnet" }));
    await screen.findAllByRole("button", { name: "Résumé (Texte)" });
    expect(genererDepuisSource).toHaveBeenCalledTimes(1);
  });

  it("ouvre sur l'essentiel, montre le passage et pose une question en un appui", async () => {
    vi.mocked(fetchGuides).mockResolvedValue([GUIDE]);
    vi.mocked(fetchSource).mockResolvedValue({ ...SOURCE, passages: [{ id: "p1", ordre: 1, texte: "U = R × I." }] });
    vi.mocked(demanderAuCarnet).mockResolvedValue({
      trouve: true, reponse: "R est la résistance.", citations: [], utilisations_restantes: 18,
    });
    render(
      <StrictMode>
        <CarnetWorkspace carnetId="c1" />
      </StrictMode>,
    );
    expect(await screen.findByText("La loi d'Ohm relie U, R et I.")).toBeTruthy();
    expect(genererGuide).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Voir dans le cours : U = R × I" }));
    const lecture = await screen.findByRole("region", { name: "Lecture : Cours du 12 novembre" });
    expect(within(lecture).getAllByRole("listitem")[0]).toHaveAttribute("aria-current", "true");

    fireEvent.click(screen.getByRole("tab", { name: "L’essentiel" }));
    fireEvent.click(screen.getByRole("button", { name: "Que veut dire R ?" }));
    expect(await screen.findByText("R est la résistance.")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Demander" })).toHaveAttribute("aria-selected", "true");
    expect(demanderAuCarnet).toHaveBeenCalledTimes(1);
    expect(demanderAuCarnet).toHaveBeenCalledWith("c1", "Que veut dire R ?", []);
  });

  it("prépare l'essentiel d'un ancien cours, et garde les fiches si l'essentiel échoue", async () => {
    vi.mocked(ajouterTexte).mockResolvedValue({ ...SOURCE, id: "s2", titre: "Résumé" });
    vi.mocked(fetchGuides).mockRejectedValue(new Error("API ancienne"));
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });
    fireEvent.click(screen.getByRole("tab", { name: "L’essentiel" }));
    fireEvent.click(screen.getByRole("button", { name: "Préparer l’essentiel" }));
    expect(await screen.findByText("La loi d'Ohm relie U, R et I.")).toBeTruthy();
    expect(genererGuide).toHaveBeenCalledWith("c1", "s1");

    vi.mocked(genererGuide).mockRejectedValue(new Error("panne"));
    fireEvent.click(screen.getByRole("tab", { name: "Sources" }));
    fireEvent.click(screen.getByRole("tab", { name: "Texte" }));
    fireEvent.change(screen.getByLabelText("Titre"), { target: { value: "Résumé" } });
    fireEvent.change(screen.getByLabelText("Contenu"), { target: { value: "U = R × I" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au carnet" }));
    expect(await screen.findByText(/n’a pas pu être préparé.*8 fiches et 4 questions/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voir les fiches" })).toBeTruthy();
  });

  it("dessine la carte d'un cours, puis explique une notion sans IA", async () => {
    vi.mocked(fetchCartes).mockRejectedValue(new Error("table absente"));
    vi.mocked(fetchGuides).mockResolvedValue([GUIDE]);
    vi.mocked(genererCarte).mockResolvedValueOnce({
      source_id: "s1",
      partiel: false,
      branches: ["Tension", "Intensité", "Résistance"].map((titre, n) => ({
        titre,
        notions: [{ titre: `Unité ${n + 1}`, explication: `Explication ${n + 1}.`, passage_id: n === 0 ? "p1" : null, formule: n === 2 ? String.raw`R = \frac{U}{I}` : null }],
      })),
    });
    vi.mocked(fetchSource).mockResolvedValue({ ...SOURCE, passages: [{ id: "p1", ordre: 1, texte: "Le volt." }] });
    render(<CarnetWorkspace carnetId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Carte" }));
    fireEvent.click(screen.getByRole("button", { name: "Dessiner la carte" }));

    const carte = await screen.findByRole("region", { name: "Cours du 12 novembre" });
    expect(within(carte).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Tension", "Intensité", "Résistance"]);
    expect(within(carte).getByText("Explication 1.").closest("[hidden]")).toBeTruthy();
    // La formule se voit sans ouvrir la notion.
    await expect.poll(() => carte.querySelector(".katex-display .mfrac")?.closest("[hidden]"), { timeout: 5000 }).toBeNull();
    expect(carte.querySelectorAll(".katex-display")).toHaveLength(1);
    const notion = within(carte).getByRole("button", { name: "Unité 1" });
    fireEvent.click(notion);
    expect(notion.getAttribute("aria-expanded")).toBe("true");
    expect(within(carte).getByText("Explication 1.").closest("[hidden]")).toBeNull();
    fireEvent.click(within(carte).getByRole("button", { name: "Voir dans le cours : Unité 1" }));
    expect(await screen.findByText("Le volt.")).toBeTruthy();

    // Un échec garde la carte déjà dessinée.
    vi.mocked(genererCarte).mockRejectedValueOnce(new Error("panne"));
    fireEvent.click(screen.getByRole("tab", { name: "L’essentiel" }));
    fireEvent.click(screen.getByRole("button", { name: "Refaire la carte" }));
    expect((await screen.findByRole("alert")).textContent).toContain("panne");
    expect(screen.getByRole("heading", { name: "Résistance" })).toBeTruthy();
    expect(genererCarte).toHaveBeenCalledTimes(2);
  });

  it("ajoute une ressource du catalogue, celles de la matière d'abord, sans IA", async () => {
    vi.mocked(fetchCarnet).mockResolvedValue({ ...(await fetchCarnet("c1")), matiere_id: "m1" });
    vi.mocked(ajouterLien).mockResolvedValue({ ...SOURCE, id: "s9", type: "lien", titre: "PhET", url: "https://example.org/PHC" });
    render(<CarnetWorkspace carnetId="c1" />);
    fireEvent.click(await screen.findByRole("tab", { name: "Ressources" }));
    const liste = await screen.findByRole("list", { name: "Ressources à ajouter" });
    expect(within(liste).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Ajouter PhET", "Ajouter Dictées"]);

    fireEvent.click(within(liste).getByRole("button", { name: "Ajouter PhET" }));
    await within(liste).findByText("Ajoutée");
    expect(ajouterLien).toHaveBeenCalledWith("c1", { titre: "PhET", url: "https://example.org/PHC", note: "Simulations." });
    expect(screen.getByRole("button", { name: "PhET (Lien)" })).toBeTruthy();
    expect(genererDepuisSource).not.toHaveBeenCalled();
  });

  it("donne à Eureka la page d'un lien ajouté avant", async () => {
    const lien = { ...SOURCE, type: "lien" as const, url: "https://fr.vikidia.org/wiki/Cellule", nb_caracteres: 0 };
    vi.mocked(fetchCarnet).mockResolvedValue({ ...(await fetchCarnet("c1")), sources: [lien] });
    vi.mocked(fetchSource)
      .mockResolvedValueOnce({ ...lien, passages: [] })
      .mockResolvedValue({ ...lien, nb_caracteres: 3000, passages: [{ id: "p1", ordre: 1, texte: "Une cellule a un noyau." }] });
    vi.mocked(lirePageDuLien).mockRejectedValueOnce(new Error("Cette page ne répond pas.")).mockResolvedValue({ ...lien, nb_caracteres: 3000 });
    render(<CarnetWorkspace carnetId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(`^${SOURCE.titre}`) }));
    fireEvent.click(await screen.findByRole("button", { name: "Donner cette page à Eureka" }));
    expect(await screen.findByText("Cette page ne répond pas.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Donner cette page à Eureka" }));
    expect(await screen.findByText("Une cellule a un noyau.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Donner cette page à Eureka" })).toBeNull();
  });

  it("ne génère pas pour un lien sans note, et explique un quota atteint", async () => {
    vi.mocked(ajouterLien).mockResolvedValue({ ...SOURCE, id: "s4", type: "lien", titre: "PhET", nb_caracteres: 0 });
    vi.mocked(fetchSource).mockResolvedValue({
      ...SOURCE,
      passages: [{ id: "p1", ordre: 1, texte: "La loi d'Ohm : U = R × I." }],
    });
    vi.mocked(genererDepuisSource).mockRejectedValue(
      new Error("Vous avez utilisé vos 10 générations du jour. Elles reviennent demain. (ia_quota_reached)"),
    );
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });

    fireEvent.click(screen.getByRole("tab", { name: "Lien" }));
    fireEvent.change(screen.getByLabelText("Titre"), { target: { value: "PhET" } });
    fireEvent.change(screen.getByLabelText("Adresse du lien"), { target: { value: "https://phet.colorado.edu" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au carnet" }));
    await screen.findByRole("button", { name: "PhET (Lien)" });
    expect(genererDepuisSource).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cours du 12 novembre (Texte)" }));
    const lecture = await screen.findByRole("region", { name: "Lecture : Cours du 12 novembre" });
    fireEvent.click(within(lecture).getByRole("button", { name: "Générer fiches et quiz avec Eureka" }));
    expect((await screen.findByRole("alert")).textContent).toContain("10 générations du jour");
    expect(genererDepuisSource).toHaveBeenCalledWith("c1", "s1");
  });

  it("lit deux photos, laisse corriger, et ajoute un seul cours", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: vi.fn() }));
    vi.mocked(lirePhoto)
      .mockResolvedValueOnce({ titre: "La loi d'Ohm", texte: "U = [?] × I", utilisations_restantes: 9 })
      .mockRejectedValueOnce(new Error("Aucun texte lisible sur cette photo."))
      .mockResolvedValueOnce({ titre: "", texte: "Exercices", utilisations_restantes: 7 });
    vi.mocked(ajouterTexte).mockResolvedValue({ ...SOURCE, id: "s2", titre: "La loi d'Ohm" });
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });
    const ajouter = screen.getByRole("button", { name: "Ajouter au carnet" });
    expect(ajouter).toBeDisabled();

    const photo = (nom: string) => new File(["x"], nom, { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Choisir des photos"), { target: { files: [photo("1.jpg"), photo("2.jpg")] } });
    const page1 = await screen.findByLabelText("Texte de la page 1");
    expect(screen.getByText("1 passage à vérifier, marqué [?]")).toBeTruthy();
    expect(await screen.findByText("Aucun texte lisible sur cette photo.")).toBeTruthy();
    expect(ajouter).toBeDisabled();

    fireEvent.change(page1, { target: { value: "U = R × I" } });
    fireEvent.click(screen.getByRole("button", { name: "Relire la page 2" }));
    await screen.findByDisplayValue("Exercices");
    expect(ajouter).toBeEnabled();
    fireEvent.click(ajouter);

    await screen.findByRole("button", { name: "La loi d'Ohm (Texte)" });
    expect(ajouterTexte).toHaveBeenCalledWith("c1", { titre: "La loi d'Ohm", contenu: "U = R × I\n\nExercices" });
    expect(genererGuide).toHaveBeenCalledWith("c1", "s2");
    expect(screen.queryByLabelText("Texte de la page 1")).toBeNull();
  });

  it("affiche le refus d'un PDF scanné", async () => {
    vi.mocked(ajouterPdf).mockRejectedValue(
      new Error("Aucun texte n'a été trouvé dans ce PDF. S'il s'agit d'une photo ou d'un scan, copiez le texte dans une source « Texte »."),
    );
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });

    fireEvent.click(screen.getByRole("tab", { name: "PDF" }));
    fireEvent.change(screen.getByLabelText("Fichier PDF (10 Mo au plus)"), {
      target: { files: [new File(["%PDF-1.4"], "scan.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au carnet" }));

    expect((await screen.findByRole("alert")).textContent).toContain("photo ou d'un scan");
  });

  it("demande confirmation avant de supprimer une source ou le carnet", async () => {
    vi.mocked(supprimerSource).mockResolvedValue(undefined);
    vi.mocked(supprimerCarnet).mockResolvedValue(undefined);
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });

    fireEvent.click(screen.getByRole("button", { name: "Supprimer la source Cours du 12 novembre" }));
    expect(supprimerSource).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    expect(await screen.findByText("Prenez un cours en photo pour commencer, ou ajoutez un texte, un lien, un PDF.")).toBeTruthy();
    expect(supprimerSource).toHaveBeenCalledWith("c1", "s1");
    expect(oublierPdf).toHaveBeenCalledWith(["s1"]);

    fireEvent.click(screen.getByRole("button", { name: "Supprimer le carnet" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmer la suppression" }));
    await vi.waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/dashboard/carnets"));
  });

  it("passe d'un onglet à l'autre et crée une fiche depuis un passage lu", async () => {
    vi.mocked(fetchFiches).mockResolvedValue([]);
    vi.mocked(fetchQuestions).mockResolvedValue([]);
    vi.mocked(fetchTentatives).mockResolvedValue([]);
    vi.mocked(fetchSource).mockResolvedValue({
      ...SOURCE,
      passages: [{ id: "p1", ordre: 1, texte: "La loi d'Ohm : U = R × I." }],
    });
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });
    expect(screen.getByRole("tab", { name: "Sources" })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("tab", { name: "Quiz" }));
    expect(await screen.findByRole("heading", { name: "Questions (0)" })).toBeTruthy();
    expect(screen.queryByRole("search")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Sources" }));
    fireEvent.click(screen.getByRole("button", { name: "Cours du 12 novembre (Texte)" }));
    const lecture = await screen.findByRole("region", { name: "Lecture : Cours du 12 novembre" });
    fireEvent.click(within(lecture).getByRole("button", { name: "Créer une fiche depuis ce passage" }));

    expect(screen.getByRole("tab", { name: "Fiches" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText("Fiche liée au passage choisi dans vos sources.")).toBeTruthy();
    expect((screen.getByLabelText("Réponse (verso)") as HTMLTextAreaElement).value).toBe("La loi d'Ohm : U = R × I.");
  });

  it("ouvre le passage cité par une réponse et garde la conversation entre les onglets", async () => {
    vi.mocked(demanderAuCarnet).mockResolvedValue({
      trouve: true,
      reponse: "U = R × I.",
      citations: [{ numero: 1, passage_id: "p1", source_id: "s1", source_titre: "Cours du 12 novembre", ordre: 1 }],
      utilisations_restantes: 19,
    });
    vi.mocked(fetchSource).mockResolvedValue({
      ...SOURCE,
      passages: [{ id: "p1", ordre: 1, texte: "La loi d'Ohm : U = R × I." }],
    });
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });

    fireEvent.click(screen.getByRole("tab", { name: "Demander" }));
    fireEvent.change(screen.getByLabelText("Votre question"), { target: { value: "Loi d'Ohm ?" } });
    fireEvent.click(screen.getByRole("button", { name: "Demander" }));
    fireEvent.click(await screen.findByRole("button", { name: "[1] Cours du 12 novembre, passage 1" }));

    expect(screen.getByRole("tab", { name: "Sources" })).toHaveAttribute("aria-selected", "true");
    const lecture = await screen.findByRole("region", { name: "Lecture : Cours du 12 novembre" });
    expect(within(lecture).getAllByRole("listitem")[0]).toHaveAttribute("aria-current", "true");
    expect(fetchSource).toHaveBeenCalledWith("c1", "s1");

    fireEvent.click(screen.getByRole("tab", { name: "Demander" }));
    expect(screen.getByText("Loi d'Ohm ?")).toBeTruthy();
  });

  it("lance l'entraînement des points faibles dans l'onglet Quiz, sans perdre les fiches", async () => {
    vi.mocked(fetchFiches).mockResolvedValue([]);
    vi.mocked(fetchQuestions).mockResolvedValue([]);
    vi.mocked(fetchTentatives).mockResolvedValue([]);
    vi.mocked(fetchPointsFaibles).mockResolvedValue([
      { fiche_id: "f1", recto: "Unité de la tension", nb_revisions: 3, nb_echecs: 3, passage_id: "p1", source_id: "s1", source_titre: "Cours du 12 novembre" },
    ]);
    vi.mocked(lancerEntrainement).mockResolvedValue({
      questions: [{ id: "n1", type: "vrai_faux", enonce: "La tension se mesure en volts.", choix: [] }],
      utilisations_restantes: 15,
    });
    render(<CarnetWorkspace carnetId="c1" />);
    await screen.findByRole("heading", { name: "PCT — électricité" });

    fireEvent.click(screen.getByRole("tab", { name: "Fiches" }));
    fireEvent.change(await screen.findByLabelText("Question (recto)"), { target: { value: "Brouillon en cours" } });
    fireEvent.click(await screen.findByRole("button", { name: "M’entraîner sur ces points avec Eureka" }));

    const entrainement = await screen.findByRole("form", { name: "Entraînement ciblé" });
    expect(screen.getByRole("tab", { name: "Quiz" })).toHaveAttribute("aria-selected", "true");
    expect(within(entrainement).getByText("1. La tension se mesure en volts.")).toBeTruthy();
    expect(lancerEntrainement).toHaveBeenCalledWith("c1");

    // L'onglet Fiches est resté monté : le brouillon n'est pas perdu.
    fireEvent.click(screen.getByRole("tab", { name: "Fiches" }));
    expect((screen.getByLabelText("Question (recto)") as HTMLTextAreaElement).value).toBe("Brouillon en cours");
  });

  it("explique qu'un carnet est introuvable", async () => {
    vi.mocked(fetchCarnet).mockRejectedValue(new Error("Carnet introuvable."));
    render(<CarnetWorkspace carnetId="inconnu" />);

    expect((await screen.findByRole("alert")).textContent).toContain("Carnet introuvable.");
    expect(screen.getByRole("link", { name: "Retour à mes carnets" })).toHaveAttribute("href", "/dashboard/carnets");
  });
});
