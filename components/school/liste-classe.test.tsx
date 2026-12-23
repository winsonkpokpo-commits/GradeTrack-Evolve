import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ListeClassePanel } from "@/components/school/liste-classe-panel";
import * as api from "@/lib/api/liste-classe";
import type { EleveClasse } from "@/lib/api/ecole";
import { decoderFichier, lireDate, lireListe } from "@/lib/ecole/liste";

vi.mock("@/lib/api/liste-classe");
afterEach(cleanup);

describe("lireListe", () => {
  const simple = (texte: string) =>
    lireListe(texte, new Date("2026-12-23")).map((l) => [l.nom, l.prenom, l.date_naissance, l.probleme]);

  it("lit un collage Excel avec en-tête, numéro et sexe", () => {
    expect(simple("N°\tMatricule\tNom\tPrénoms\tSexe\tDate de naissance\n1\tA12\tDOSSOU YOVO\tAwa Marie\tF\t02/03/2014\n\n")).toEqual([
      ["DOSSOU YOVO", "Awa Marie", "2014-03-02", null],
    ]);
  });

  it("lit le matricule quand sa colonne a un titre", () => {
    const lire = (texte: string) => lireListe(texte).map((l) => [l.nom, l.matricule, l.probleme]);
    expect(lire("N° EducMaster;Nom;Prénom\n112233;TEST;Awa\n;TEST;Koffi")).toEqual([
      ["TEST", "112233", null],
      ["TEST", null, null],
    ]);
    expect(lire(`Nom;Prénom;Matricule\nTEST;Awa;${"1".repeat(31)}`)[0][2]).toBe("Matricule trop long");
  });

  it("lit sans en-tête, en CSV ou en une seule colonne", () => {
    expect(simple("1;DOSSOU;Awa;2/3/2014\n2;TEST;Koffi;")).toEqual([
      ["DOSSOU", "Awa", "2014-03-02", null],
      ["TEST", "Koffi", null, null],
    ]);
    expect(simple("1. DOSSOU YOVO Awa Marie\nTest Koffi")).toEqual([
      ["DOSSOU YOVO", "Awa Marie", null, null],
      ["Test", "Koffi", null, null],
    ]);
    expect(simple("Nom et prénoms;Date de naissance\nTEST Sena;2013-01-05")).toEqual([["TEST", "Sena", "2013-01-05", null]]);
  });

  it("signale les lignes à corriger au lieu de deviner", () => {
    expect(simple("Nom;Prénom;Naissance\nSEUL;;\nTEST;Awa;31/02/2014\nTEST;Koffi;01/01/2030").map((l) => l[3])).toEqual([
      "Nom ou prénom manquant",
      "Date de naissance illisible",
      "Date de naissance impossible",
    ]);
    expect(lireDate("3")).toBeNull();
  });

  it("décode un CSV enregistré par Excel sous Windows", () => {
    expect(decoderFichier(new Uint8Array([0x41, 0xef, 0x73, 0x73, 0x61]).buffer)).toBe("Aïssa");
  });
});

describe("ListeClassePanel", () => {
  const LIGNE = { id: "l1", nom: "TEST", prenom: "Awa", date_naissance: null, inscription_id: null, statut: "a_rejoindre" as const };
  const ELEVES = [
    { inscription_id: "i1", liaison_id: "x", eleve_id: "e1", nom: "Teste", prenom: "Awa", email: "a@example.test", date_debut: null },
  ] as EleveClasse[];
  const SANS_ELEVE: EleveClasse[] = [];

  beforeEach(() => vi.clearAllMocks());

  it("vérifie la liste avant de l’importer", async () => {
    vi.mocked(api.fetchListeClasse).mockResolvedValue({ peut_gerer: true, lignes: [] });
    vi.mocked(api.importerListe).mockResolvedValue({ ajoutes: 1, doublons: 0, rattaches: 0 });
    render(<ListeClassePanel classeId="c1" eleves={SANS_ELEVE} />);
    fireEvent.click(await screen.findByRole("button", { name: "Importer la liste" }));
    fireEvent.change(screen.getByLabelText("Élèves, un par ligne"), { target: { value: "TEST\tAwa\nSEUL\t" } });
    fireEvent.click(screen.getByRole("button", { name: "Vérifier la liste" }));
    expect(screen.getByRole("heading", { name: "1 élève à ajouter" })).toHaveFocus();
    expect(screen.getByText(/Ligne 2/)).toHaveTextContent("Nom ou prénom manquant");
    expect(api.importerListe).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ajouter 1 élève" }));
    await waitFor(() =>
      expect(api.importerListe).toHaveBeenCalledWith("c1", [{ nom: "TEST", prenom: "Awa", date_naissance: null, matricule: null }]),
    );
    expect(await screen.findByText("1 élève ajouté.")).toBeInTheDocument();
  });

  it("rattache à la main un élève dont le nom diffère", async () => {
    vi.mocked(api.fetchListeClasse).mockResolvedValue({ peut_gerer: true, lignes: [LIGNE] });
    render(<ListeClassePanel classeId="c1" eleves={ELEVES} />);
    fireEvent.change(await screen.findByLabelText("Awa Teste"), { target: { value: "l1" } });
    fireEvent.click(screen.getByRole("button", { name: "Rattacher Awa Teste" }));
    await waitFor(() => expect(api.rattacherLigne).toHaveBeenCalledWith("c1", "l1", "i1"));
  });

  it("montre la liste sans action à un professeur non principal", async () => {
    vi.mocked(api.fetchListeClasse).mockResolvedValue({ peut_gerer: false, lignes: [LIGNE] });
    render(<ListeClassePanel classeId="c1" eleves={ELEVES} />);
    expect(await screen.findByText(/0 sur 1 élève/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
