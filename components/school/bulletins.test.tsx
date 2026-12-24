import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BulletinsPanel } from "@/components/school/bulletins-panel";
import { MesBulletins } from "@/components/school/mes-bulletins";
import * as api from "@/lib/api/bulletins";
import { fetchFichesClasse, fetchImagesFamille } from "@/lib/api/fiches";
import { fetchMoyennesClasse } from "@/lib/api/moyennes";
import { moyenneEnLettres } from "@/lib/classe/bulletin";

vi.mock("@/lib/api/bulletins");
vi.mock("@/lib/api/moyennes");
vi.mock("@/lib/api/fiches");

const contenu = (nom: string, moyenne: number | null, plus: Partial<api.ContenuBulletin> = {}): api.ContenuBulletin => ({
  ecole: { nom: "École Test", ville: "Ville", commune: "Ville", departement: null, entete: "BP 1" },
  annee: "2026-2027",
  periode: { rang: 1, nom: "Trimestre 1", derniere: false, calendrier: "trimestre" },
  classe: { nom: "6e A", niveau: "6e", serie: null, effectif: 2, professeur_principal: null, classes: 2, min: 9, max: 14.5, moyenne: 11.75 },
  eleve: { nom, prenom: "Ama", date_naissance: "2013-01-02" },
  matieres: [
    {
      matiere_id: "m1", nom: "Maths", coefficient: 4, interrogations: 14, devoirs: [14], composition: 15.5, moyenne,
      rang: 1, ex_aequo: false, etat: "complete", min: 9, max: 14.5, moyenne_classe: 11.75, professeur: "Prof Test",
      appreciation: "Bien", appreciation_saisie: null,
    },
  ],
  points: moyenne === null ? null : moyenne * 4, coefficients: 4, moyenne, rang: moyenne === null ? null : 1,
  ex_aequo: false, etat: moyenne === null ? "incomplete" : "complete", bilans: [], annuelle: null, appreciation: null,
  distinction: "felicitations", sanction: null, decision: null, heures_absence: null, ...plus,
});

function classe(plus: Partial<api.BulletinsClasse> = {}): api.BulletinsClasse {
  return {
    close_le: null, publiee_le: null, derniere: false,
    droits: { cloturer: true, conseil: true, matieres: ["m1"] },
    reglages: { etablissement_id: "e1", entete: null, tableau_honneur: 12, encouragements: 13, felicitations: 14, passage: 10 },
    journal: [],
    eleves: [
      { inscription_id: "i1", contenu: contenu("agbo", 14.5), distinction_choisie: null, heures_saisies: null },
      { inscription_id: "i2", contenu: contenu("zinsou", 9, { distinction: null }), distinction_choisie: null, heures_saisies: null },
    ],
    ...plus,
  };
}

const IMAGE = "data:image/jpeg;base64,AAAA";
const trimestres = [
  { id: "t1", classe_id: "c1", eleve_id: null, nom: "Trimestre 1", date_debut: "2026-09-15", date_fin: null },
];
const panneau = (props = {}) => render(<BulletinsPanel classeId="c1" trimestres={trimestres} {...props} />);

beforeEach(() => {
  vi.resetAllMocks();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  vi.mocked(api.fetchBulletins).mockResolvedValue(classe());
  vi.mocked(fetchFichesClasse).mockRejectedValue(new Error("images indisponibles"));
  vi.mocked(fetchImagesFamille).mockResolvedValue({ bulletins: { b1: "e" }, logos: {}, photos: { e: IMAGE } });
  vi.mocked(fetchMoyennesClasse).mockResolvedValue({
    calendrier: "trimestre", periodes: [], matieres: [], eleves: [], anomalies: [], notes_isolees: 0,
  });
});
afterEach(cleanup);

describe("Bulletins", () => {
  it("écrit la moyenne en lettres", () => {
    expect([12, 12.05, 9.71, 15.8, 0.99, 11.21].map(moyenneEnLettres)).toEqual([
      "douze", "douze virgule zéro cinq", "neuf virgule soixante et onze", "quinze virgule quatre-vingts",
      "zéro virgule quatre-vingt-dix-neuf", "onze virgule vingt et un",
    ]);
  });

  it("affiche le bulletin d'un élève, prêt à imprimer", async () => {
    panneau();
    fireEvent.click(await screen.findByRole("button", { name: "Voir le bulletin de AGBO Ama" }));
    const bulletin = await screen.findByRole("article", { name: "Bulletin de AGBO Ama" });
    expect(bulletin).toHaveTextContent("quatorze virgule cinquante");
    expect(bulletin).toHaveTextContent("Félicitations");
    expect(within(bulletin).getByRole("row", { name: /Maths/ })).toHaveTextContent("58,00");
    expect(screen.queryByRole("article", { name: /ZINSOU/ })).toBeNull();
  });

  it("enregistre une appréciation en quittant le champ, et garde le texte après un échec", async () => {
    panneau();
    const champ = await screen.findByLabelText(/AGBO Ama/, { selector: "textarea" });
    expect(champ).toHaveAttribute("placeholder", "Bien");
    fireEvent.blur(champ);
    expect(api.enregistrerAppreciations).not.toHaveBeenCalled();
    vi.mocked(api.enregistrerAppreciations).mockRejectedValueOnce(new Error("coupure"));
    fireEvent.change(champ, { target: { value: " Régulier " } });
    fireEvent.blur(champ);
    expect(await screen.findByText("Non enregistré : coupure")).toBeInTheDocument();
    expect(champ).toHaveValue(" Régulier ");
    fireEvent.blur(champ);
    expect(await screen.findByText("Enregistré")).toBeInTheDocument();
    expect(api.enregistrerAppreciations).toHaveBeenLastCalledWith("c1", "t1", "m1", [{ inscription_id: "i1", texte: "Régulier" }]);
  });

  it("propose une phrase à toute la classe, et n'enregistre qu'après relecture", async () => {
    panneau();
    fireEvent.click(await screen.findByRole("button", { name: "Proposer pour 2 élèves" }));
    const champ = screen.getByLabelText(/AGBO Ama/, { selector: "textarea" }) as HTMLTextAreaElement;
    const premiere = champ.value;
    expect(premiere).not.toBe("");
    fireEvent.blur(champ);
    expect(api.enregistrerAppreciations).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Autre idée pour AGBO Ama" }));
    const seconde = champ.value;
    expect(seconde).not.toBe(premiere);
    fireEvent.click(screen.getByRole("button", { name: "Garder les 2 propositions" }));
    expect(await screen.findByText("2 appréciations enregistrées.")).toBeInTheDocument();
    expect(api.enregistrerAppreciations).toHaveBeenCalledTimes(1);
    expect(api.enregistrerAppreciations).toHaveBeenCalledWith("c1", "t1", "m1", [
      { inscription_id: "i1", texte: seconde }, { inscription_id: "i2", texte: expect.any(String) },
    ]);
    expect(champ).toHaveValue(seconde);
    expect(screen.queryByRole("button", { name: /^Garder/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Proposer pour/ })).toBeNull();
  });

  it("corriger une proposition l'enregistre ; la retirer rend le texte d'avant", async () => {
    panneau();
    fireEvent.click(await screen.findByRole("button", { name: "Proposer une phrase pour AGBO Ama" }));
    const champ = screen.getByLabelText(/AGBO Ama/, { selector: "textarea" });
    fireEvent.change(champ, { target: { value: "Bon travail,\n à l'oral aussi." } });
    fireEvent.blur(champ);
    expect(await screen.findByText("Enregistré")).toBeInTheDocument();
    expect(api.enregistrerAppreciations).toHaveBeenLastCalledWith("c1", "t1", "m1", [
      { inscription_id: "i1", texte: "Bon travail, à l'oral aussi." },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Proposer une phrase pour AGBO Ama" }));
    expect(champ).not.toHaveValue("Bon travail, à l'oral aussi.");
    fireEvent.click(screen.getByRole("button", { name: "Retirer la proposition pour AGBO Ama" }));
    expect(champ).toHaveValue("Bon travail, à l'oral aussi.");
    expect(api.enregistrerAppreciations).toHaveBeenCalledTimes(1);
  });

  it("ne prépare pas d'office une moyenne provisoire", async () => {
    const donnees = classe();
    donnees.eleves[1].contenu.matieres[0].etat = "provisoire";
    vi.mocked(api.fetchBulletins).mockResolvedValue(donnees);
    panneau();
    expect(await screen.findByRole("button", { name: "Proposer pour 1 élève" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Proposer une phrase pour ZINSOU Ama" })).toBeInTheDocument();
  });

  it("garde les autres élèves quand l'un d'eux a quitté la classe", async () => {
    const parti = new Error("Un élève n'est plus inscrit dans la classe. (eleve_hors_classe)");
    vi.mocked(api.enregistrerAppreciations).mockImplementation(async (_c, _t, _m, lignes) => {
      if (lignes.some((l) => l.inscription_id === "i2")) throw parti;
    });
    panneau();
    fireEvent.click(await screen.findByRole("button", { name: "Proposer pour 2 élèves" }));
    fireEvent.click(screen.getByRole("button", { name: "Garder les 2 propositions" }));
    expect(await screen.findByText(/^1 appréciation enregistrée\. 1 élève n’est plus dans la classe\./)).toBeInTheDocument();
  });

  it("compare avec la période précédente", async () => {
    vi.mocked(api.fetchBulletins).mockImplementation(async (_c, t) =>
      t === "t1" ? classe({ eleves: [{ ...classe().eleves[0], contenu: contenu("agbo", 11) }] }) : classe(),
    );
    panneau({
      trimestres: [trimestres[0], { ...trimestres[0], id: "t2", nom: "Trimestre 2", date_debut: "2026-09-16" }],
    });
    expect(await screen.findByText(/3,50/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Proposer une phrase pour AGBO Ama" }));
    const champ = screen.getByLabelText(/AGBO Ama/, { selector: "textarea" }) as HTMLTextAreaElement;
    expect(champ.value).toContain("En progrès depuis le trimestre précédent.");
  });

  it("propose l'appréciation du conseil, enregistrée avec le reste", async () => {
    panneau();
    fireEvent.click(await screen.findByRole("button", { name: "Conseil de classe : AGBO Ama" }));
    const dialogue = screen.getByRole("dialog", { name: "AGBO Ama" });
    fireEvent.click(within(dialogue).getByRole("button", { name: "Proposer une phrase" }));
    const texte = (within(dialogue).getByLabelText(/Appréciation du conseil/) as HTMLTextAreaElement).value;
    expect(texte).toContain("Point fort : Maths.");
    expect(api.enregistrerConseil).not.toHaveBeenCalled();
    fireEvent.click(within(dialogue).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() =>
      expect(api.enregistrerConseil).toHaveBeenCalledWith("c1", "t1", [expect.objectContaining({ appreciation: texte })]),
    );
  });

  it("enchaîne les élèves pendant le conseil", async () => {
    panneau();
    fireEvent.click(await screen.findByRole("button", { name: "Conseil de classe : AGBO Ama" }));
    const dialogue = screen.getByRole("dialog", { name: "AGBO Ama" });
    expect(within(dialogue).getByRole("option", { name: "Automatique : Félicitations" })).toBeInTheDocument();
    fireEvent.change(within(dialogue).getByLabelText("Sanction"), { target: { value: "blame" } });
    fireEvent.change(within(dialogue).getByLabelText(/Heures/), { target: { value: "3" } });
    fireEvent.click(within(dialogue).getByRole("button", { name: "Enregistrer et suivant" }));
    const suivant = await screen.findByRole("dialog", { name: "ZINSOU Ama" });
    expect(api.enregistrerConseil).toHaveBeenCalledWith("c1", "t1", [
      { inscription_id: "i1", appreciation: null, distinction: null, sanction: "blame", decision: null, heures_absence: 3 },
    ]);
    expect(within(suivant).queryByRole("button", { name: "Enregistrer et suivant" })).toBeNull();
  });

  it("bloque la clôture tant qu'il manque des notes", async () => {
    vi.mocked(fetchMoyennesClasse).mockResolvedValue({
      calendrier: "trimestre", periodes: [], matieres: [], eleves: [], notes_isolees: 0,
      anomalies: [{ rang: 1, matiere_id: "m1", matiere: "Conduite", manque: ["note"], eleves_sans_saisie: 0 }],
    });
    panneau();
    expect(await screen.findByText(/aucune note/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clôturer la période" })).toBeDisabled();
  });

  it("clôture, puis publie, et demande un motif pour rouvrir", async () => {
    panneau();
    fireEvent.click(await screen.findByRole("button", { name: "Clôturer la période" }));
    vi.mocked(api.fetchBulletins).mockResolvedValue(classe({ close_le: "2026-12-20T10:00:00Z" }));
    fireEvent.click(screen.getByRole("button", { name: "Clôturer" }));
    expect(await screen.findByRole("heading", { name: "Période clôturée" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Conseil de classe/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Appréciations" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Publier aux familles" }));
    fireEvent.click(screen.getByRole("button", { name: "Publier" }));
    await waitFor(() => expect(api.publierBulletins).toHaveBeenCalledWith("c1", "t1", true));
    await waitFor(() => expect(screen.getByRole("button", { name: "Rouvrir" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Rouvrir" }));
    expect(screen.getByLabelText(/Motif/)).toBeRequired();
    fireEvent.change(screen.getByLabelText(/Motif/), { target: { value: "Note corrigée" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Rouvrir" }));
    await waitFor(() => expect(api.rouvrirPeriode).toHaveBeenCalledWith("c1", "t1", "Note corrigée"));
  });

  it("ne valide le passage que des élèves au seuil", async () => {
    const annee = (moyenne: number) => ({ annuelle: { moyenne, rang: 1, ex_aequo: false, etat: "complete" as const } });
    vi.mocked(api.fetchBulletins).mockResolvedValue(
      classe({
        derniere: true,
        eleves: [
          { inscription_id: "i1", contenu: contenu("agbo", 14.5, { ...annee(10), heures_absence: 7 }), distinction_choisie: "aucune", heures_saisies: null },
          { inscription_id: "i2", contenu: contenu("zinsou", 9, annee(9.98)), distinction_choisie: null, heures_saisies: null },
        ],
      }),
    );
    panneau();
    fireEvent.click(await screen.findByRole("button", { name: /Valider le passage des 1/ }));
    await waitFor(() =>
      expect(api.enregistrerConseil).toHaveBeenCalledWith("c1", "t1", [
        expect.objectContaining({ inscription_id: "i1", decision: "passe", distinction: "aucune", heures_absence: null }),
      ]),
    );
  });

  it("sans droit : consultation seule", async () => {
    vi.mocked(api.fetchBulletins).mockResolvedValue(classe({ droits: { cloturer: false, conseil: false, matieres: [] } }));
    panneau();
    expect(await screen.findByRole("button", { name: "Voir le bulletin de AGBO Ama" })).toBeInTheDocument();
    for (const nom of [/Clôturer/, /Conseil de classe/]) expect(screen.queryByRole("button", { name: nom })).toBeNull();
    expect(screen.queryByText("Réglages des bulletins de l’école")).toBeNull();
  });

  it("montre à la famille les bulletins publiés, et rien avant", async () => {
    vi.mocked(api.fetchMesBulletins).mockResolvedValueOnce([]);
    const { container } = render(<MesBulletins />);
    await waitFor(() => expect(api.fetchMesBulletins).toHaveBeenCalledWith(undefined));
    expect(container).toBeEmptyDOMElement();
    cleanup();
    vi.mocked(api.fetchMesBulletins).mockResolvedValueOnce([
      { id: "b1", publie_le: "2026-12-21T08:00:00Z", contenu: contenu("agbo", 14.5) },
    ]);
    render(<MesBulletins eleveId="e1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Voir le bulletin/ }));
    expect(await screen.findByRole("article", { name: "Bulletin de AGBO Ama" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Photo de AGBO Ama" })).toHaveAttribute("src", IMAGE);
  });

  it("montre logo, photo, matricule et moyennes par groupe", async () => {
    const base = contenu("agbo", 14.5);
    const francais = { ...base.matieres[0], matiere_id: "m2", nom: "Français", groupe: "litteraires" as const, coefficient: 3, moyenne: 12 };
    vi.mocked(api.fetchBulletins).mockResolvedValue(
      classe({
        eleves: [
          {
            inscription_id: "i1", distinction_choisie: null, heures_saisies: null,
            contenu: {
              ...base,
              eleve: { ...base.eleve, matricule: "M-005" },
              matieres: [{ ...base.matieres[0], groupe: "scientifiques" }, francais],
              groupes: [
                { groupe: "litteraires", moyenne: 12, coefficients: 3 },
                { groupe: "scientifiques", moyenne: 14.5, coefficients: 4 },
              ],
            },
          },
        ],
      }),
    );
    vi.mocked(fetchFichesClasse).mockResolvedValue({
      peut_gerer: true, logo: IMAGE,
      eleves: [{ inscription_id: "i1", nom: "agbo", prenom: "Ama", actif: true, matricule: "M-005", photo: IMAGE }],
    });
    panneau();
    fireEvent.click(await screen.findByRole("button", { name: "Voir le bulletin de AGBO Ama" }));
    const bulletin = await screen.findByRole("article", { name: "Bulletin de AGBO Ama" });
    expect(bulletin).toHaveTextContent("M-005");
    expect(bulletin.querySelectorAll("img")).toHaveLength(2);
    const lignes = within(bulletin).getAllByRole("row").map((l) => l.textContent);
    expect(lignes[1]).toContain("Français");
    expect(lignes[2]).toContain("Matières littéraires12,00336,00");
    expect(lignes[4]).toContain("Matières scientifiques14,50458,00");
  });
});
