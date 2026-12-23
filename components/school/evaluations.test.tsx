import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { EvaluationsPanel, periodeDuJour } from "@/components/school/evaluations-panel";
import { lireNote } from "@/components/school/grille-notes";
import { compteConnecte, ErreurReseau } from "@/lib/api/client";
import * as api from "@/lib/api/evaluations";
import { statistiquesEvaluation } from "@/lib/classe/statistiques";

vi.mock("@/lib/api/evaluations");
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  compteConnecte: vi.fn(),
}));

const evaluation: api.Evaluation = {
  id: "ev-1", matiere_id: "m1", matiere_nom: "Maths", trimestre_id: "t1", trimestre_nom: "T1",
  type: "interrogation", titre: "Interrogation 1", date_evaluation: "2026-10-01", bareme: 20,
  publiee_le: null, effectif: 2, saisies: 0, absents: 0,
};
const eleves: api.NoteEleve[] = [
  { inscription_id: "i1", nom: "ADJOVI", prenom: "Awa", statut: null, valeur: null },
  { inscription_id: "i2", nom: "BIO", prenom: "Koffi", statut: null, valeur: null },
];
const trimestres = [
  { id: "t1", classe_id: "c1", nom: "T1", date_debut: "2026-09-14", date_fin: "2026-12-20" },
  { id: "t2", classe_id: "c1", nom: "T2", date_debut: "2027-01-05", date_fin: "2027-03-31" },
];
const matieres: api.ProfesseurMatiere[] = [
  { matiere_id: "m1", matiere_nom: "Maths", professeur_id: "p1", professeur_nom: "Prof TEST", a_moi: true },
  { matiere_id: "m2", matiere_nom: "SVT", professeur_id: "p2", professeur_nom: "Autre TEST", a_moi: false },
];
const onNotesPubliees = vi.fn();

const afficher = (lectureSeule = false, liste = matieres) =>
  render(
    <EvaluationsPanel
      classeId="c1" lectureSeule={lectureSeule} matieres={liste}
      onNotesPubliees={onNotesPubliees} trimestres={trimestres}
    />,
  );
const ouvrir = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Ouvrir Interrogation 1, Maths" }));
  return screen.findByLabelText("ADJOVI Awa");
};
const taper = (champ: HTMLElement, value: string) => {
  fireEvent.focus(champ);
  fireEvent.change(champ, { target: { value } });
};

beforeEach(() => {
  vi.resetAllMocks();
  const memoire = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => memoire.get(k) ?? null,
    setItem: (k: string, v: string) => void memoire.set(k, v),
    removeItem: (k: string) => void memoire.delete(k),
  });
  vi.mocked(compteConnecte).mockResolvedValue("prof-1");
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  vi.mocked(api.fetchEvaluations).mockResolvedValue([evaluation]);
  vi.mocked(api.fetchNotesEvaluation).mockResolvedValue(eleves);
  vi.mocked(api.enregistrerNotes).mockResolvedValue(undefined);
  vi.mocked(api.publierEvaluation).mockResolvedValue(undefined);
});
afterEach(cleanup);

it("lit les notes à la française et refuse le reste", () => {
  expect(lireNote(" 12,5 ", 20)).toBe(12.5);
  expect(lireNote("0", 20)).toBe(0);
  for (const faux of ["", "-1", "20,5", "12,345", "douze", "1e1"]) expect(lireNote(faux, 20)).toBeNull();
});

it("propose la période du jour", () => {
  expect(periodeDuJour(trimestres, "2026-10-01")).toBe("t1");
  expect(periodeDuJour(trimestres, "2026-12-28")).toBe("t1");
  expect(periodeDuJour(trimestres, "2027-02-01")).toBe("t2");
  expect(periodeDuJour(trimestres, "2026-08-01")).toBe("t1");
  expect(periodeDuJour([], "2026-08-01")).toBe("");
});

it("crée une évaluation puis ouvre la grille", async () => {
  vi.mocked(api.fetchEvaluations).mockResolvedValueOnce([]);
  vi.mocked(api.creerEvaluation).mockResolvedValue({ id: "ev-1" });
  afficher();
  fireEvent.click(await screen.findByRole("button", { name: "Nouvelle évaluation" }));
  expect(screen.queryByRole("option", { name: "SVT" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-10-01" } });
  fireEvent.change(screen.getByLabelText("Période"), { target: { value: "t1" } });
  fireEvent.submit(screen.getByRole("form", { name: "Nouvelle évaluation" }));
  expect(await screen.findByLabelText("ADJOVI Awa")).toBeInTheDocument();
  expect(api.creerEvaluation).toHaveBeenCalledWith("c1", {
    matiere_id: "m1", trimestre_id: "t1", type: "interrogation", titre: null,
    date_evaluation: "2026-10-01", bareme: 20,
  });
});

it("enregistre chaque note et passe à l’élève suivant avec Entrée", async () => {
  afficher();
  const premier = await ouvrir();
  premier.focus();
  taper(premier, "12,5");
  fireEvent.keyDown(premier, { key: "Enter" });
  const second = screen.getByLabelText("BIO Koffi");
  expect(second).toHaveFocus();
  await waitFor(() =>
    expect(api.enregistrerNotes).toHaveBeenCalledWith("c1", "ev-1", [
      { inscription_id: "i1", statut: "note", valeur: 12.5 },
    ]),
  );
  taper(second, "a");
  fireEvent.keyDown(second, { key: "Enter" });
  await waitFor(() =>
    expect(api.enregistrerNotes).toHaveBeenLastCalledWith("c1", "ev-1", [
      { inscription_id: "i2", statut: "absent", valeur: null },
    ]),
  );
  expect(screen.getByRole("button", { name: "Absent : BIO Koffi" })).toHaveAttribute("aria-pressed", "true");
  expect(await screen.findByText("Toutes les notes sont enregistrées.")).toBeInTheDocument();
});

it("signale une note impossible sans l’envoyer et bloque la publication", async () => {
  afficher();
  const premier = await ouvrir();
  taper(premier, "25");
  fireEvent.blur(premier);
  expect(premier).toHaveAccessibleDescription("Erreur : Entrez une note entre 0 et 20.");
  fireEvent.click(screen.getByRole("button", { name: "Publier les notes" }));
  await waitFor(() => expect(premier).toHaveFocus());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.enregistrerNotes).not.toHaveBeenCalled();
  expect(api.publierEvaluation).not.toHaveBeenCalled();
});

const CLE = "gt:notes:prof-1:ev-1";
const coupure = () => new ErreurReseau("Impossible de joindre l’API.");
const envoyees = () => vi.mocked(api.enregistrerNotes).mock.lastCall?.[2];

it("garde les notes sur l’appareil pendant une coupure, puis les envoie au retour du réseau", async () => {
  vi.mocked(api.enregistrerNotes).mockRejectedValue(coupure());
  afficher();
  const premier = await ouvrir();
  taper(premier, "8");
  fireEvent.blur(premier);
  expect(await screen.findByText(/1 note\(s\) en attente.*gardées sur cet appareil/)).toBeInTheDocument();
  const gardees = localStorage.getItem(CLE)!;
  expect(JSON.parse(gardees)).toEqual([
    { inscription_id: "i1", statut: "note", valeur: 8, avant: { statut: null, valeur: null } },
  ]);
  expect(gardees).not.toContain("ADJOVI");

  fireEvent.click(screen.getByRole("button", { name: "Publier les notes" }));
  expect(await screen.findByText(/la publication attend/)).toBeInTheDocument();
  expect(api.publierEvaluation).not.toHaveBeenCalled();

  vi.mocked(api.enregistrerNotes).mockResolvedValue(undefined);
  fireEvent(window, new Event("online"));
  await waitFor(() => expect(localStorage.getItem(CLE)).toBeNull());
  expect(envoyees()).toEqual([{ inscription_id: "i1", statut: "note", valeur: 8 }]);
  expect(screen.queryByText(/en attente/)).toBeNull();
});

it("renvoie aussitôt si le réseau revient pendant un envoi qui échoue", async () => {
  let echouer: (cause: Error) => void = () => {};
  vi.mocked(api.enregistrerNotes)
    .mockImplementationOnce(() => new Promise((_resoudre, rejeter) => { echouer = rejeter; }))
    .mockResolvedValue(undefined);
  afficher();
  const premier = await ouvrir();
  taper(premier, "8");
  fireEvent.blur(premier);
  await waitFor(() => expect(api.enregistrerNotes).toHaveBeenCalledTimes(1));
  fireEvent(window, new Event("online"));
  echouer(coupure());
  await waitFor(() => expect(localStorage.getItem(CLE)).toBeNull());
  expect(api.enregistrerNotes).toHaveBeenCalledTimes(2);
});

it("quitte la grille hors connexion, la rouvre, et envoie plus tard", async () => {
  vi.mocked(api.enregistrerNotes).mockRejectedValue(coupure());
  afficher();
  const premier = await ouvrir();
  taper(premier, "8");
  fireEvent.blur(premier);
  await screen.findByText(/en attente/);
  vi.mocked(api.fetchNotesEvaluation).mockRejectedValue(coupure());
  fireEvent.click(screen.getByRole("button", { name: "Retour aux évaluations" }));
  expect(await screen.findByText(/1 note\(s\) gardée\(s\) sur cet appareil/)).toBeInTheDocument();
  vi.mocked(api.enregistrerNotes).mockResolvedValue(undefined);
  expect(await ouvrir()).toHaveValue("8");
  await waitFor(() => expect(localStorage.getItem(CLE)).toBeNull());
});

it("envoie à la réouverture, mais demande si la note a changé ailleurs", async () => {
  const avant = { statut: null, valeur: null };
  localStorage.setItem(CLE, JSON.stringify([
    { inscription_id: "i1", statut: "note", valeur: 8, avant },
    { inscription_id: "i2", statut: "note", valeur: 9, avant },
  ]));
  localStorage.setItem("gt:notes:autre:ev-1", JSON.stringify([{ inscription_id: "i1", statut: "note", valeur: 1, avant }]));
  vi.mocked(api.fetchNotesEvaluation).mockResolvedValue([eleves[0], { ...eleves[1], statut: "note", valeur: 15 }]);
  afficher();
  expect(await ouvrir()).toHaveValue("8");
  await waitFor(() => expect(envoyees()).toEqual([{ inscription_id: "i1", statut: "note", valeur: 8 }]));
  const second = screen.getByLabelText("BIO Koffi");
  expect(second).toHaveValue("9");
  expect(second).toHaveAccessibleDescription(/a changé depuis \(15\)/);
  taper(second, "15");
  fireEvent.blur(second);
  await waitFor(() => expect(localStorage.getItem(CLE)).toBeNull());
  expect(api.enregistrerNotes).toHaveBeenCalledTimes(1);
});

it("explique un refus du serveur et permet d’abandonner la saisie", async () => {
  vi.mocked(api.enregistrerNotes).mockRejectedValue(new Error("Élève parti."));
  afficher();
  const premier = await ouvrir();
  taper(premier, "8");
  fireEvent.blur(premier);
  expect(await screen.findByText(/1 note\(s\) non enregistrée\(s\) : Élève parti/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Abandonner ces notes" }));
  await waitFor(() => expect(screen.getByLabelText("ADJOVI Awa")).toHaveValue(""));
  expect(localStorage.getItem(CLE)).toBeNull();
});

it("calcule les résultats sans confondre absents, dispensés et zéros", async () => {
  const n = (statut: api.StatutNote | null, valeur: number | null = null) => ({ statut, valeur });
  const s = statistiquesEvaluation(
    [n("note", 0), n("note", 5), n("note", 10), n("note", 20), n("absent"), n("dispense"), n(null)], 20,
  );
  expect(s).toMatchObject({ presents: 4, absents: 1, dispenses: 1, moyenne: 8.75, moyenneAvecAbsents: 7, max: 20, min: 0, sousLaMoyenne: 2 });
  expect(s.tranches.map((t) => t.nombre)).toEqual([1, 1, 1, 1]);
  expect(statistiquesEvaluation([n("absent")], 20)).toMatchObject({ moyenne: null, moyenneAvecAbsents: 0, max: null });

  vi.mocked(api.fetchNotesEvaluation).mockResolvedValue([{ ...eleves[0], statut: "note", valeur: 12 }, { ...eleves[1], statut: "absent" }]);
  afficher();
  await ouvrir();
  const resultats = screen.getByRole("region", { name: "Résultats de la classe" });
  expect(resultats).toHaveTextContent("1 élève a composé · 1 absent");
  expect(resultats).toHaveTextContent("Moyenne12/206/20 avec les absents à 0");
});

it("demande avant de marquer absents les élèves sans note, puis publie", async () => {
  afficher();
  await ouvrir();
  fireEvent.click(screen.getByRole("button", { name: "Publier les notes" }));
  expect(api.publierEvaluation).not.toHaveBeenCalled();
  expect(await screen.findByRole("dialog", { name: "2 élève(s) sans note" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Marquer absents et publier" }));
  await waitFor(() => expect(api.publierEvaluation).toHaveBeenCalledWith("c1", "ev-1", true, true));
  await waitFor(() => expect(onNotesPubliees).toHaveBeenCalled());
});

it("n’efface pas une note publiée", async () => {
  vi.mocked(api.fetchEvaluations).mockResolvedValue([{ ...evaluation, publiee_le: "2026-10-02T08:00:00Z", saisies: 2 }]);
  vi.mocked(api.fetchNotesEvaluation).mockResolvedValue([{ ...eleves[0], statut: "note", valeur: 12 }]);
  afficher();
  const premier = await ouvrir();
  taper(premier, "");
  fireEvent.blur(premier);
  expect(screen.getByRole("alert")).toHaveTextContent("Note publiée");
  expect(api.enregistrerNotes).not.toHaveBeenCalled();
});

it("reste consultable en lecture seule, historique compris", async () => {
  vi.mocked(api.fetchJournalNotes).mockResolvedValue([{
    id: 1, cree_le: "2026-10-02T08:00:00Z", auteur: "Prof TEST", action: "note",
    evaluation: "Maths · Interrogation 1", eleve: "Awa ADJOVI", avant: "7/20", apres: "8/20",
  }]);
  afficher(true);
  const resume = await screen.findByText("Historique des notes publiées");
  const details = resume.closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  expect(await screen.findByText("Note modifiée — Awa ADJOVI : 7/20 → 8/20")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Nouvelle évaluation" })).toBeNull();
  expect(await ouvrir()).toHaveAttribute("readonly");
  expect(screen.queryByRole("button", { name: "Publier les notes" })).toBeNull();
});

it("laisse la direction et les collègues consulter sans modifier", async () => {
  afficher(false, matieres.map((m) => ({ ...m, a_moi: false })));
  expect(await screen.findByText(/Aucune matière ne vous est attribuée/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Nouvelle évaluation" })).toBeNull();
  expect(await ouvrir()).toHaveAttribute("readonly");
  expect(screen.getByText(/seul le professeur de la matière \(Prof TEST\)/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Supprimer" })).toBeNull();
});
