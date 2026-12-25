import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DONNEES, DROITS, DUREES, QUI_VOIT, SERVICES } from "@/lib/confidentialite";
import { EN } from "@/lib/langue/en";
import { PageConfidentialite } from "./page-confidentialite";

describe("Politique de confidentialité", () => {
  afterEach(cleanup);

  it("dit qui voit quoi, sans dépendre des couleurs", () => {
    render(<PageConfidentialite langue="fr" />);
    const carnets = screen.getByRole("row", { name: /Carnets et fiches/ });
    expect(within(carnets).getAllByRole("cell").map((c) => c.textContent)).toEqual(["Oui", "Non", "Non", "Non"]);
    const messages = screen.getByRole("row", { name: /Messages parent et professeur/ });
    expect(within(messages).getByText("Seulement s’ils sont signalés")).toBeInTheDocument();
  });

  it("ne promet pas de contact tant qu'il n'est pas réglé", () => {
    render(<PageConfidentialite langue="fr" />);
    expect(screen.getByText(/seront publiés ici avant l’accueil de vrais élèves/)).toBeInTheDocument();
  });

  it("est entièrement traduite", () => {
    const textes = [...[...DONNEES, ...SERVICES, ...DUREES, ...DROITS].map(([, detail]) => detail), ...QUI_VOIT.map((l) => l.quoi)];
    expect(textes.filter((texte) => !Object.hasOwn(EN, texte))).toEqual([]);
  });
});
