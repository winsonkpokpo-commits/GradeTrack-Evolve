import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnneeScolairePanel } from "@/components/school/annee-scolaire-panel";
import * as api from "@/lib/api/annee-scolaire";
import type { ClasseScolaireGeree, EtablissementAdmin } from "@/lib/api/ecole";
import { anneeDe, anneeSuivante, destinationProposee, periodesParDefaut } from "@/lib/ecole/annee";

vi.mock("@/lib/api/annee-scolaire");

const ETAB = { id: "e1", nom: "CEG Test", ville: "Cotonou", calendrier: "semestre" } as EtablissementAdmin;
const classe = (id: string, nom: string, niveau: string, serie: string | null = null): ClasseScolaireGeree => ({
  id, nom, niveau, serie, etablissement_id: "e1", etablissement_nom: "CEG Test",
  annee_scolaire: "2026-2027", annee_close: false,
});
const CLASSES = [classe("c6", "6e A", "6e"), classe("c5", "5e A", "5e"), classe("c3", "3e A", "3e")];
const ANNEE = {
  id: "a1", libelle: "2026-2027", statut: "en_cours" as const, nombre_classes: 3,
  periodes: periodesParDefaut("2026-2027", "semestre"),
};
const eleve = (n: string, classe_id: string) => ({
  inscription_id: n, classe_id, nom: "Test", prenom: n, email: `${n}@example.test`,
});

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.fetchAnnees).mockResolvedValue([ANNEE]);
});

describe("lib/ecole/annee", () => {
  it("calcule l’année scolaire et la suivante", () => {
    expect(anneeDe(new Date(2026, 11, 22))).toBe("2026-2027");
    expect(anneeDe(new Date(2027, 5, 1))).toBe("2026-2027");
    expect(anneeSuivante("2026-2027")).toBe("2027-2028");
  });

  it("propose la classe suivante sans deviner l’orientation", () => {
    const secondes = [classe("2c", "2nde C", "2nde", "C"), classe("1c", "1re C", "1re", "C"), classe("1d", "1re D", "1re", "D")];
    const toutes = [...CLASSES, classe("c5b", "5e B", "5e"), ...secondes, classe("t", "Tle D", "Tle", "D")];
    expect(destinationProposee(CLASSES[0], toutes)).toBe("c5");
    expect(destinationProposee(secondes[0], toutes)).toBe("1c");
    expect(destinationProposee(CLASSES[2], toutes)).toBe("");
    expect(destinationProposee(toutes.at(-1)!, toutes)).toBe("aucune");
  });
});

describe("AnneeScolairePanel", () => {
  it("ouvre la première année avec les dates proposées", async () => {
    vi.mocked(api.fetchAnnees).mockResolvedValueOnce([]);
    vi.mocked(api.ouvrirAnnee).mockResolvedValue({ classes_rattachees: 3 });
    const onChange = vi.fn();
    render(<AnneeScolairePanel etablissement={ETAB} classes={CLASSES} onChange={onChange} />);
    fireEvent.click(await screen.findByRole("button", { name: /Ouvrir l’année/ }));
    expect(screen.getAllByLabelText("Début")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /Ouvrir l’année/ }));
    expect(await screen.findByText(/3 classes rattachées/)).toBeInTheDocument();
    const libelle = anneeDe(new Date());
    expect(api.ouvrirAnnee).toHaveBeenCalledWith("e1", { libelle, periodes: periodesParDefaut(libelle, "semestre") });
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("répartit les élèves, récapitule, puis confirme", async () => {
    vi.mocked(api.fetchElevesPassage).mockResolvedValue([eleve("Awa", "c6"), eleve("Koffi", "c6"), eleve("Sena", "c3")]);
    vi.mocked(api.passerAnnee).mockResolvedValue({ classes_reconduites: 3, eleves_inscrits: 2, eleves_sans_classe: 1 });
    render(<AnneeScolairePanel etablissement={ETAB} classes={CLASSES} onChange={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Préparer 2027-2028" }));
    expect(await screen.findByLabelText("Les élèves de 6e A passent en")).toHaveValue("c5");
    expect(screen.getByLabelText("Les élèves de 3e A passent en")).toBeInvalid();
    fireEvent.change(screen.getByLabelText("Les élèves de 3e A passent en"), { target: { value: "aucune" } });
    fireEvent.change(screen.getByLabelText("Koffi Test"), { target: { value: "c6" } });
    fireEvent.click(screen.getByRole("button", { name: "Vérifier avant de confirmer" }));

    const titre = await screen.findByRole("heading", { name: "Clore 2026-2027 et ouvrir 2027-2028 ?" });
    await waitFor(() => expect(titre).toHaveFocus());
    expect(within(titre.parentElement!).getByText("5e A 2027-2028 : 1 élève")).toBeInTheDocument();
    expect(api.passerAnnee).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clore 2026-2027 et ouvrir 2027-2028" }));
    await waitFor(() => expect(api.passerAnnee).toHaveBeenCalledOnce());
    expect(vi.mocked(api.passerAnnee).mock.calls[0][1].destinations).toEqual([
      { inscription_id: "Awa", classe_id: "c5" },
      { inscription_id: "Koffi", classe_id: "c6" },
      { inscription_id: "Sena", classe_id: null },
    ]);
    expect(await screen.findByText(/2 élèves en classe, 1 sans classe/)).toBeInTheDocument();
  });
});
