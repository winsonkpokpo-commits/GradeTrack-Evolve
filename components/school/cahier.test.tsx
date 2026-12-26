import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnnoncesPanel } from "@/components/school/annonces-panel";
import { CahierPanel } from "@/components/school/cahier-panel";
import { MonCahier } from "@/components/school/mon-cahier";
import * as api from "@/lib/api/cahier";
import * as cours from "@/lib/api/cours";
import * as carnets from "@/lib/api/carnets";
import { styleMatiere } from "@/components/school/pastille-matiere";
import { echeance, jourDeCours, parEcheance, semaineDe } from "@/lib/classe/cahier";

vi.mock("@/lib/api/cahier");
vi.mock("@/lib/api/carnets");
vi.mock("@/lib/api/cours", async (original) => ({
  ...(await original<typeof import("@/lib/api/cours")>()),
  fetchCours: vi.fn(), preparerCours: vi.fn(), corrigerCours: vi.fn(), envoyerCours: vi.fn(), recupererCours: vi.fn(),
  lirePdfCours: vi.fn(), lirePhotoCours: vi.fn(),
}));
vi.mock("@/lib/documents/photo", () => ({ preparerPhoto: (f: File) => Promise.resolve(f) }));

const cahier = (plus: Partial<api.Cahier> = {}): api.Cahier => ({
  matieres: [{ matiere_id: "m1", nom: "Maths" }],
  seances: [],
  documents: [],
  ...plus,
});
const document: api.DocumentFamille = {
  id: "d1", matiere_id: "m1", matiere: "Maths", titre: "Fiche", url: null, contenu: "Le cours", le: "2027-01-10T08:00:00Z",
};
const travail = (plus: Partial<api.Travail> = {}): api.Travail => ({
  id: "t1", matiere: "Maths", travail: "Ex. 3", a_rendre_le: "2027-01-12", donne_le: "2027-01-10", fait: false, ...plus,
});
const taper = (nom: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(nom), { target: { value } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 0, 11, 8, 30) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Cahier de texte du professeur", () => {
  it("ouvre le jour même, demande une date seulement s'il y a du travail, et garde la saisie en cas d'erreur", async () => {
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier());
    vi.mocked(api.enregistrerCahier).mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue({ id: "s1" });
    render(<CahierPanel classeId="c1" />);
    expect(await screen.findByRole("button", { name: /lundi 11 janvier, aujourd’hui/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Pour quand ?")).toBeNull();
    taper("Fait en classe", "Fractions");
    taper("À faire à la maison", "Ex. 3");
    fireEvent.click(screen.getByRole("button", { name: "Dans 2 jours" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la séance" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    expect(screen.getByLabelText("Fait en classe")).toHaveValue("Fractions");
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la séance" }));
    expect(await screen.findByText(/les élèves voient le travail/)).toBeInTheDocument();
    expect(api.enregistrerCahier).toHaveBeenLastCalledWith("c1", {
      matiere_id: "m1", jour: "2027-01-11", contenu: "Fractions", travail: "Ex. 3", a_rendre_le: "2027-01-13",
    });
  });

  it("reprend la séance déjà écrite ; la direction lit sans formulaire", async () => {
    const seance = {
      id: "s1", matiere_id: "m1", matiere: "Maths", jour: "2027-01-08", contenu: "Aires", travail: null, a_rendre_le: null,
      modifiable: true,
    };
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier({ seances: [seance] }));
    render(<CahierPanel classeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Semaine précédente" }));
    fireEvent.click(screen.getByRole("button", { name: /vendredi 8 janvier : Maths/ }));
    expect(screen.getByLabelText("Fait en classe")).toHaveValue("Aires");
    // Une saisie en cours ne se perd pas sans prévenir.
    const confirmer = vi.spyOn(window, "confirm").mockReturnValue(false);
    taper("Fait en classe", "Aires et volumes");
    fireEvent.click(screen.getByRole("button", { name: /jeudi 7 janvier/ }));
    expect(confirmer).toHaveBeenCalled();
    expect(screen.getByLabelText("Fait en classe")).toHaveValue("Aires et volumes");
    cleanup();
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier({ matieres: [], seances: [{ ...seance, modifiable: false }] }));
    render(<CahierPanel classeId="c1" />);
    expect(await screen.findByText("Rien d’écrit pour lundi 11 janvier.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Semaine précédente" }));
    fireEvent.click(screen.getByRole("button", { name: /vendredi 8 janvier : Maths/ }));
    expect(screen.getByText("Aires")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("partage un texte de cours", async () => {
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier());
    vi.mocked(api.ajouterDocument).mockResolvedValue({ id: "d1" });
    render(<CahierPanel classeId="c1" />);
    fireEvent.click(await screen.findByText("Partager un document"));
    taper("Titre", "Fiche");
    fireEvent.click(screen.getByLabelText("Un texte de cours"));
    taper(/Texte, que/, "Le cours");
    fireEvent.click(screen.getByRole("button", { name: "Partager avec la classe" }));
    await waitFor(() =>
      expect(api.ajouterDocument).toHaveBeenCalledWith("c1", { matiere_id: "m1", titre: "Fiche", url: null, contenu: "Le cours" }),
    );
  });
});

describe("Cours préparé par l'IA", () => {
  const contenu: cours.ContenuCours = {
    resume: "Un partage.", points: [{ texte: "Le dénominateur", passage: 1 }], termes: [], questions: ["Pourquoi ?"],
    fiches: [{ recto: "R1", verso: "V1", passage: null }, { recto: "R2", verso: "V2", passage: null }],
    quiz: [{ type: "vrai_faux", enonce: "1/2 vaut 0,5", choix: [], reponses_acceptees: ["vrai"], explication: null, passage: 1 }],
  };
  const lu = (plus: Partial<cours.CoursClasse> = {}): cours.CoursClasse => ({
    document_id: "d1", matiere: "Maths", titre: "Fractions", contenu: "Le cours", modifiable: true, publie_le: null,
    cours: null, ...plus,
  });

  it("partage un PDF, prépare tout seul, corrige puis envoie", async () => {
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier());
    vi.mocked(api.ajouterDocument).mockResolvedValue({ id: "d1" });
    vi.mocked(cours.lirePdfCours).mockResolvedValue({ texte: "Le cours", coupe: false });
    vi.mocked(cours.fetchCours).mockResolvedValue(lu());
    vi.mocked(cours.preparerCours).mockResolvedValue(lu({ cours: contenu }));
    render(<CahierPanel classeId="c1" />);
    fireEvent.click(await screen.findByText("Partager un document"));
    fireEvent.click(screen.getByLabelText("Un texte de cours"));
    fireEvent.change(screen.getByLabelText("Remplir depuis un PDF"), { target: { files: [new File(["x"], "Fractions.pdf")] } });
    expect(await screen.findByText(/Texte rempli/)).toBeInTheDocument();
    expect(screen.getByLabelText("Titre")).toHaveValue("Fractions");
    fireEvent.click(screen.getByRole("button", { name: "Partager avec la classe" }));
    expect(await screen.findByText("Un partage.")).toBeInTheDocument();
    expect(cours.preparerCours).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Bonne réponse").parentElement).toHaveTextContent("vrai");

    fireEvent.click(screen.getByRole("button", { name: "Corriger" }));
    expect(screen.queryByRole("button", { name: "Envoyer à la classe" })).toBeNull();
    taper("Résumé", "Un partage égal.");
    fireEvent.click(screen.getByRole("button", { name: "Retirer la fiche 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Corrections enregistrées.")).toBeInTheDocument();
    expect(cours.corrigerCours).toHaveBeenCalledWith("d1", {
      ...contenu, resume: "Un partage égal.", fiches: [contenu.fiches[1]],
    });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer à la classe" }));
    expect(await screen.findByText("Envoyé")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cahier de texte" }));
    expect(await screen.findByText("Documents de la classe")).toBeInTheDocument();
  });

  it("lit les photos du cours, donne le titre et prépare", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: vi.fn() }));
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier());
    vi.mocked(api.ajouterDocument).mockResolvedValue({ id: "d1" });
    vi.mocked(cours.lirePhotoCours).mockResolvedValue({ titre: "Fractions", texte: "Un partage" });
    vi.mocked(cours.fetchCours).mockResolvedValue(lu({ cours: contenu }));
    render(<CahierPanel classeId="c1" />);
    fireEvent.click(await screen.findByText("Partager un document"));
    const partager = screen.getByRole("button", { name: "Partager avec la classe" });
    expect(partager).toBeDisabled();
    const photo = new File(["x"], "1.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Choisir des photos"), { target: { files: [photo] } });
    expect(await screen.findByLabelText("Texte de la page 1")).toHaveValue("Un partage");
    expect(cours.lirePhotoCours).toHaveBeenCalledWith("c1", "m1", photo);
    expect(screen.getByLabelText("Titre")).toHaveValue("Fractions");
    fireEvent.click(partager);
    expect(await screen.findByText("Un partage.")).toBeInTheDocument();
    expect(api.ajouterDocument).toHaveBeenCalledWith("c1", { matiere_id: "m1", titre: "Fractions", url: null, contenu: "Un partage" });
  });

  it("ne prépare rien si la case est décochée ; garde la page en cas de panne", async () => {
    const d = { ...document, cours: null, modifiable: true };
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier({ documents: [d] }));
    vi.mocked(api.ajouterDocument).mockResolvedValue({ id: "d1" });
    vi.mocked(cours.fetchCours).mockResolvedValue(lu());
    vi.mocked(cours.preparerCours).mockRejectedValue(new Error("Eureka est occupée"));
    render(<CahierPanel classeId="c1" />);
    fireEvent.click(await screen.findByText("Partager un document"));
    fireEvent.click(screen.getByLabelText("Un texte de cours"));
    taper("Titre", "Fiche");
    taper(/Texte, que/, "Le cours");
    fireEvent.click(screen.getByLabelText(/Préparer un résumé/));
    fireEvent.click(screen.getByRole("button", { name: "Partager avec la classe" }));
    expect(await screen.findByText("Document partagé avec la classe.")).toBeInTheDocument();
    expect(cours.fetchCours).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Préparer avec Eureka : Fiche" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Eureka est occupée");
    expect(screen.getByRole("button", { name: "Préparer avec Eureka" })).toBeEnabled();
  });

  it("montre où en est chaque cours ; la direction lit seulement", async () => {
    const taille = { nb_points: 1, nb_fiches: 2, nb_questions: 1 };
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier({
      matieres: [],
      documents: [
        { ...document, modifiable: true, cours: { ...taille, publie_le: null, nb_eleves: 0 } },
        { ...document, id: "d2", titre: "Aires", modifiable: false, cours: { ...taille, publie_le: "2027-01-10T08:00:00Z", nb_eleves: 3 } },
      ],
    }));
    vi.mocked(cours.fetchCours).mockResolvedValue(lu({ modifiable: false, cours: contenu, publie_le: "2027-01-10T08:00:00Z" }));
    render(<CahierPanel classeId="c1" />);
    expect(await screen.findByText("À relire")).toBeInTheDocument();
    expect(screen.getByText("Envoyé, ajouté par 3 élèves")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Relire et envoyer : Fiche" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voir : Aires" }));
    expect(await screen.findByText("Un partage.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Corriger|Envoyer|Refaire/ })).toBeNull();
  });

  it("l'élève copie le cours préparé au lieu du texte seul", async () => {
    const d = { ...document, cours: { nb_points: 1, nb_fiches: 2, nb_questions: 0, carnet_id: null } };
    vi.mocked(api.fetchMonCahier).mockResolvedValue({ travaux: [], seances: [], documents: [d] });
    vi.mocked(cours.recupererCours).mockResolvedValue({ carnet_id: "k9" });
    render(<MonCahier complet />);
    expect(await screen.findByText("Maths : résumé, 2 fiches")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter à mon carnet : Fiche" }));
    expect(await screen.findByRole("link", { name: /Ouvrir le carnet/ })).toHaveAttribute("href", "/dashboard/carnets/k9");
    expect(carnets.ajouterTexte).not.toHaveBeenCalled();
  });
});

describe("Cahier de l'élève et du parent", () => {
  it("fait disparaître un travail coché, permet d'annuler, et le garde si l'envoi échoue", async () => {
    vi.mocked(api.fetchMonCahier).mockResolvedValue({
      travaux: [travail(), travail({ id: "t0", travail: "Vieux", fait: true, a_rendre_le: "2027-01-09" })], seances: [], documents: [],
    });
    vi.mocked(api.cocherTravail).mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined).mockRejectedValue(new Error("Coupure"));
    render(<MonCahier />);
    const fait = await screen.findByRole("button", { name: "C’est fait : Maths, Ex. 3" });
    expect(screen.queryByText("Vieux")).toBeNull();
    expect(screen.getByRole("heading", { name: /demain/i })).toBeInTheDocument();
    expect(screen.getByText("1 à faire")).toBeInTheDocument();
    fireEvent.click(fait);
    expect(api.cocherTravail).toHaveBeenCalledWith("t1", true);
    expect(await screen.findByText("Tout est fait, bravo !")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /C’est fait/ })).toBeNull();
    expect(screen.getByText("Déjà fait (1)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(api.cocherTravail).toHaveBeenLastCalledWith("t1", false);
    fireEvent.click(await screen.findByRole("button", { name: /C’est fait/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    expect(screen.getByRole("button", { name: /C’est fait/ })).toBeEnabled();
  });

  it("le parent lit sans cocher ; rien ne s'affiche sans travail", async () => {
    vi.mocked(api.fetchMonCahier).mockResolvedValue({ travaux: [travail({ fait: true })], seances: [], documents: [document] });
    render(<MonCahier complet eleveId="e1" />);
    expect(await screen.findByText("Déjà fait (1)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /C’est fait|Remettre/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /carnet/ })).toBeNull();
    cleanup();
    vi.mocked(api.fetchMonCahier).mockResolvedValue({ travaux: [], seances: [], documents: [document] });
    const { container } = render(<MonCahier />);
    await waitFor(() => expect(api.fetchMonCahier).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
  });

  it("range un document dans le carnet existant de la matière", async () => {
    vi.mocked(api.fetchMonCahier).mockResolvedValue({ travaux: [], seances: [], documents: [document] });
    vi.mocked(carnets.fetchCarnets).mockResolvedValue([{ id: "k1", titre: "maths " } as carnets.Carnet]);
    render(<MonCahier complet />);
    fireEvent.click(await screen.findByRole("button", { name: "Ajouter à mon carnet : Fiche" }));
    expect(await screen.findByRole("link", { name: /Ouvrir le carnet/ })).toHaveAttribute("href", "/dashboard/carnets/k1");
    expect(carnets.creerCarnet).not.toHaveBeenCalled();
    expect(carnets.ajouterTexte).toHaveBeenCalledWith("k1", { titre: "Fiche", contenu: "Le cours" });
  });

  it("dit l'échéance simplement", () => {
    expect(echeance("2027-01-11")).toBe("pour aujourd’hui");
    expect(echeance("2027-01-15")).toBe("pour vendredi 15 janvier");
    expect(echeance("2027-01-08")).toMatch(/^en retard/);
    expect(parEcheance([travail({ a_rendre_le: "2027-01-08" }), travail()]).map((g) => g.cle)).toEqual(["retard", "2027-01-12"]);
    expect(semaineDe("2027-01-10")).toEqual(["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09"]);
    expect(jourDeCours("2027-01-10")).toBe("2027-01-11");
    expect(styleMatiere("Éducation physique et sportive")).not.toBe(styleMatiere("Physique-Chimie"));
  });
});

describe("Annonces", () => {
  const ecole: api.AnnoncesEcole = {
    etablissement_id: "ec1", etablissement: "École Test", peut_publier: true, classes: [{ id: "c1", nom: "6e A" }],
    niveaux: ["6e"], annonces: [],
  };
  it("la direction publie pour un niveau", async () => {
    vi.mocked(api.fetchAnnonces).mockResolvedValue([ecole]);
    vi.mocked(api.publierAnnonce).mockResolvedValue({ id: "a1" });
    render(<AnnoncesPanel />);
    fireEvent.click(await screen.findByText("Écrire une annonce"));
    taper("Pour qui", "niveau:6e");
    taper("Titre", "Réunion");
    taper("Message", "Samedi");
    fireEvent.click(screen.getByRole("button", { name: "Publier l’annonce" }));
    expect(await screen.findByText(/Annonce publiée/)).toBeInTheDocument();
    expect(api.publierAnnonce).toHaveBeenCalledWith("ec1", { classe_id: null, niveau: "6e", titre: "Réunion", message: "Samedi" });
  });

  it("le professeur lit sans pouvoir publier, et ne voit rien sans annonce", async () => {
    const annonce = { id: "a1", titre: "Réunion", message: "Samedi", classe: null, niveau: null, le: "2027-01-11T07:00:00" };
    vi.mocked(api.fetchAnnonces).mockResolvedValue([
      { ...ecole, peut_publier: false, annonces: [annonce] },
      { ...ecole, etablissement_id: "ec2", etablissement: "Vide", peut_publier: false },
    ]);
    render(<AnnoncesPanel />);
    expect(await screen.findByText(/Toute l’école, aujourd’hui/)).toBeInTheDocument();
    expect(screen.queryByText(/Vide/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("réessaie seul une fois, puis propose de réessayer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(api.fetchAnnonces).mockReset().mockRejectedValueOnce(new Error("x")).mockRejectedValueOnce(new Error("x"));
      vi.mocked(api.fetchAnnonces).mockResolvedValue([ecole]);
      render(<AnnoncesPanel />);
      await vi.advanceTimersByTimeAsync(1000);
      expect(screen.queryByRole("alert")).toBeNull();
      await vi.advanceTimersByTimeAsync(2500);
      expect(await screen.findByRole("alert")).toHaveTextContent("Les annonces n’ont pas pu être chargées.");
      fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
      expect(await screen.findByRole("heading", { name: /École Test/ })).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
