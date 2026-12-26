import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Entraide } from "@/components/school/entraide";
import { EntraideAccueil } from "@/components/school/entraide-accueil";
import * as api from "@/lib/api/entraide";

vi.mock("@/lib/api/entraide");

const reponse = (id: string, plus: Partial<api.ReponseEntraide> = {}): api.ReponseEntraide => ({
  id, texte: `Réponse ${id}`, le: "2027-01-11T10:00:00Z", auteur: "Koffi TEST", du_personnel: false, de_moi: false,
  etat: "visible", utile: false, confirmee: false, nouvelle: false, ...plus,
});
const question = (id: string, plus: Partial<api.QuestionEntraide> = {}): api.QuestionEntraide => ({
  id, classe_id: "c1", matiere: "Maths", texte: `Question ${id}`, le: "2027-01-11T10:00:00Z", auteur: "Ama TEST",
  du_personnel: false, de_moi: false, etat: "visible", peut_confirmer: false, reponses: [], ...plus,
});
const fil = (questions: api.QuestionEntraide[], plus: Partial<api.Entraide> = {}): api.Entraide => ({
  adulte: false, questions,
  classes: [{ id: "c1", nom: "6e A", ouverte: true, matieres: [{ id: "m1", nom: "Maths" }, { id: "m2", nom: "SVT" }] }], ...plus,
});
const clic = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(cleanup);

describe("Entraide de l'élève", () => {
  it("pose une question, puis vide le formulaire", async () => {
    vi.mocked(api.fetchEntraide).mockResolvedValue(fil([]));
    render(<Entraide />);
    const zone = await screen.findByLabelText("Votre question");
    expect(screen.getByRole("button", { name: "Demander à la classe" })).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "SVT" }));
    fireEvent.change(zone, { target: { value: " Pourquoi ? " } });
    clic("Demander à la classe");
    await waitFor(() => expect(zone).toHaveValue(""));
    expect(api.demanderEntraide).toHaveBeenCalledWith("c1", "m2", "Pourquoi ?");
  });

  it("garde le texte quand l'envoi échoue", async () => {
    vi.mocked(api.fetchEntraide).mockResolvedValue(fil([question("q1")]));
    vi.mocked(api.repondreEntraide).mockRejectedValue(new Error("Coupure"));
    render(<Entraide />);
    fireEvent.click(await screen.findByRole("button", { name: "Répondre" }));
    fireEvent.change(screen.getByLabelText("Votre réponse"), { target: { value: "Divise" } });
    clic("Envoyer la réponse");
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    expect(screen.getByLabelText("Votre réponse")).toHaveValue("Divise");
  });

  it("marque ce qui a aidé, signale, et filtre", async () => {
    vi.mocked(api.fetchEntraide).mockResolvedValue(
      fil([question("q1", { de_moi: true, reponses: [reponse("r1", { nouvelle: true })] }), question("q2")]),
    );
    render(<Entraide />);
    fireEvent.click(await screen.findByRole("button", { name: "Ça m’a aidé" }));
    await waitFor(() => expect(api.marquerUtile).toHaveBeenCalledWith("r1", true));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Signaler" })[0]).toBeEnabled());
    // Sa propre question se retire ; elle ne se signale pas.
    expect(screen.getAllByRole("button", { name: "Signaler" })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Signaler" })[0]);
    await waitFor(() => expect(api.signalerEntraide).toHaveBeenCalledWith("r1"));
    expect(screen.queryByRole("button", { name: /Confirmer/ })).not.toBeInTheDocument();
    clic("Sans réponse");
    expect(screen.queryByText("Question q1")).not.toBeInTheDocument();
    expect(screen.getByText("Question q2")).toBeInTheDocument();
  });

  it("explique à l'auteur que son message est caché", async () => {
    vi.mocked(api.fetchEntraide).mockResolvedValue(fil([question("q1", { de_moi: true, etat: "verification" })]));
    render(<Entraide />);
    expect(await screen.findByText(/jusqu’à la décision d’un adulte/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Garder|Répondre|précision/ })).not.toBeInTheDocument();
  });

  it("ne permet plus d'écrire une fois l'année close", async () => {
    vi.mocked(api.fetchEntraide).mockResolvedValue(
      fil([question("q1")], { classes: [{ id: "c1", nom: "6e A", ouverte: false, matieres: [] }] }),
    );
    render(<Entraide />);
    expect(await screen.findByText("Question q1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Répondre|Demander|Signaler/ })).not.toBeInTheDocument();
  });
});

describe("Entraide du professeur", () => {
  it("place les signalements en premier, garde ou retire, et confirme", async () => {
    vi.mocked(api.fetchEntraide).mockResolvedValue(
      fil(
        [
          question("q1", { peut_confirmer: true, reponses: [reponse("r1")] }),
          question("q2", { reponses: [reponse("r2", { etat: "verification" })] }),
        ],
        { adulte: true },
      ),
    );
    const onChange = vi.fn();
    render(<Entraide classeId="c1" onChange={onChange} />);
    await screen.findByText("Question q1");
    expect(api.fetchEntraide).toHaveBeenCalledWith("c1");
    expect(screen.queryByText("Qu’est-ce qui vous bloque ?")).not.toBeInTheDocument();
    const premiere = screen.getByText(/^Question q2/).closest("li")!;
    expect(premiere.previousElementSibling).toBeNull();
    fireEvent.click(within(premiere).getByRole("button", { name: "Garder, rien de grave" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(api.garderEntraide).toHaveBeenCalledWith("r2");
    clic("Confirmer cette réponse");
    await waitFor(() => expect(api.confirmerReponse).toHaveBeenCalledWith("r1", true));
  });
});

describe("Entraide sur l'accueil", () => {
  it("annonce les réponses, et disparaît sans classe", async () => {
    vi.mocked(api.fetchResumeEntraide).mockResolvedValueOnce({ ouverte: true, nouvelles_reponses: 2, attendent: 1, a_verifier: {} });
    const { unmount } = render(<EntraideAccueil />);
    expect(await screen.findByText("2 nouvelles réponses à vos questions")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lire les réponses" })).toHaveAttribute("href", "/ecole/entraide");
    unmount();
    vi.mocked(api.fetchResumeEntraide).mockResolvedValueOnce({ ouverte: false, nouvelles_reponses: 0, attendent: 0, a_verifier: {} });
    const { container } = render(<EntraideAccueil />);
    await waitFor(() => expect(api.fetchResumeEntraide).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
  });
});
