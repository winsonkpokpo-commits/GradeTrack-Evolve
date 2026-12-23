import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FichesElevesPanel } from "@/components/school/fiches-eleves-panel";
import { LogoEtablissement } from "@/components/school/logo-etablissement";
import * as api from "@/lib/api/fiches";
import type { EleveClasse } from "@/lib/api/ecole";
import { reduireImage } from "@/lib/ecole/image";

vi.mock("@/lib/api/fiches");
vi.mock("@/lib/ecole/image");

const IMAGE = "data:image/jpeg;base64,AAAA";
const ELEVES = [{ inscription_id: "i1" }] as EleveClasse[];
const fiche = { inscription_id: "i1", nom: "agbo", prenom: "Ama", actif: true, matricule: null, photo: null };
const fichier = new File(["x"], "a.jpg", { type: "image/jpeg" });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(reduireImage).mockResolvedValue(IMAGE);
  vi.mocked(api.fetchFichesClasse).mockResolvedValue({ peut_gerer: true, logo: null, eleves: [fiche] });
});
afterEach(cleanup);

function ouvrir(props = {}) {
  render(<FichesElevesPanel classeId="c1" eleves={ELEVES} {...props} />);
  expect(api.fetchFichesClasse).not.toHaveBeenCalled();
  const details = screen.getByRole("group") as HTMLDetailsElement;
  details.open = true;
  fireEvent(details, new Event("toggle"));
}

describe("FichesElevesPanel", () => {
  it("ne charge les photos qu'à l'ouverture, puis en ajoute et en retire", async () => {
    ouvrir();
    fireEvent.change(await screen.findByLabelText("Ajouter la photo de AGBO Ama"), { target: { files: [fichier] } });
    await waitFor(() => expect(api.enregistrerPhoto).toHaveBeenCalledWith("c1", "i1", IMAGE));
    fireEvent.click(await screen.findByRole("button", { name: "Retirer la photo de AGBO Ama" }));
    await waitFor(() => expect(api.enregistrerPhoto).toHaveBeenLastCalledWith("c1", "i1", null));
  });

  it("enregistre le matricule en quittant le champ, et signale un doublon", async () => {
    ouvrir();
    const champ = await screen.findByLabelText(/Matricule de AGBO Ama/);
    fireEvent.blur(champ);
    expect(api.enregistrerMatricule).not.toHaveBeenCalled();
    fireEvent.change(champ, { target: { value: "M1" } });
    vi.mocked(api.enregistrerMatricule).mockRejectedValueOnce(new Error("Déjà pris."));
    fireEvent.blur(champ);
    expect(await screen.findByRole("alert")).toHaveTextContent("AGBO Ama : Déjà pris.");
    expect(champ).toBeInvalid();
    fireEvent.blur(champ);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(api.enregistrerMatricule).toHaveBeenLastCalledWith("c1", "i1", "M1");
  });

  it("en consultation, rien ne se modifie", async () => {
    ouvrir({ lectureSeule: true });
    expect(await screen.findByText("Sans matricule")).toBeInTheDocument();
    expect(screen.queryByLabelText(/photo/)).toBeNull();
  });
});

describe("LogoEtablissement", () => {
  it("ajoute le logo, et montre une image refusée", async () => {
    vi.mocked(api.fetchLogo).mockResolvedValue({ image: null });
    render(<LogoEtablissement etablissementId="e1" modifiable nom="École Test" />);
    const champ = await screen.findByLabelText("Ajouter le logo de École Test");
    vi.mocked(reduireImage).mockRejectedValueOnce(new Error("Image illisible."));
    fireEvent.change(champ, { target: { files: [fichier] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Image illisible.");
    fireEvent.change(champ, { target: { files: [fichier] } });
    expect(await screen.findByRole("img", { name: "Logo de École Test" })).toHaveAttribute("src", IMAGE);
    expect(api.enregistrerLogo).toHaveBeenCalledWith("e1", IMAGE);
  });
});
