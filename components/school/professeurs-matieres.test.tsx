import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ProfesseursMatieresPanel } from "@/components/school/professeurs-matieres-panel";
import * as code from "@/lib/api/code-classe";
import * as api from "@/lib/api/evaluations";

vi.mock("@/lib/api/evaluations");
vi.mock("@/lib/api/code-classe");

const matieres = [
  { matiere_id: "m1", matiere_nom: "Maths", professeur_id: "p1", professeur_nom: "Awa TEST", a_moi: false },
  { matiere_id: "m2", matiere_nom: "SVT", professeur_id: null, professeur_nom: null, a_moi: false },
];
const onChange = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(code.fetchProfesseursClasse).mockResolvedValue([
    { professeur_id: "p1", nom: "TEST", prenom: "Awa", specialite: null, est_principal: false },
    { professeur_id: "p2", nom: "TEST", prenom: "Koffi", specialite: null, est_principal: false },
  ]);
  vi.mocked(api.attribuerMatieres).mockResolvedValue(undefined);
});
afterEach(cleanup);

it("n’envoie que les matières modifiées", async () => {
  render(<ProfesseursMatieresPanel classeId="c1" lectureSeule={false} matieres={matieres} onChange={onChange} />);
  const svt = await screen.findByLabelText("SVT");
  expect(screen.getByLabelText("Maths")).toHaveValue("p1");
  expect(screen.getByText(/1 matière\(s\) sans professeur/)).toBeInTheDocument();
  fireEvent.change(svt, { target: { value: "p2" } });
  fireEvent.click(screen.getByRole("button", { name: "Enregistrer les professeurs" }));
  await waitFor(() =>
    expect(api.attribuerMatieres).toHaveBeenCalledWith("c1", [{ matiere_id: "m2", professeur_id: "p2" }]),
  );
  expect(await screen.findByText("Professeurs enregistrés.")).toBeInTheDocument();
  expect(onChange).toHaveBeenCalledOnce();
});

it("reste consultable par le surveillant général", async () => {
  render(<ProfesseursMatieresPanel classeId="c1" lectureSeule matieres={matieres} onChange={onChange} />);
  expect(await screen.findByLabelText("Maths")).toBeDisabled();
  expect(screen.queryByRole("button")).toBeNull();
});
