import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { ReponseCitee } from "@/components/carnet/reponse-citee";
import { TexteEnLigne } from "@/components/ui/texte-riche";

afterEach(cleanup);
const latex = String.raw;

it("dessine les formules et garde les renvois au cours", async () => {
  const citation = { numero: 3, passage_id: "p", source_id: "s", source_titre: "Racines", ordre: 1 };
  const { container } = render(
    <ReponseCitee
      onCitation={() => {}}
      reponse={{
        trouve: true, interroge: false, utilisations_restantes: 1, citations: [citation],
        reponse: latex`La **racine cubique** s'écrit $\sqrt[3]{x}$ [3].` + "\n- un\n- deux",
      }}
    />,
  );
  expect((await screen.findByText("racine cubique")).closest("strong")).toBeTruthy();
  await expect.poll(() => container.querySelector(".katex mroot"), { timeout: 5000 }).toBeTruthy();
  expect(screen.getByRole("button", { name: "Source 3 : Racines, passage 1" })).toBeTruthy();
  expect(container.querySelectorAll("ul li")).toHaveLength(2);
  expect(container.textContent).not.toContain("**");
});

it("écrit en clair une formule que le dessin refuse, sans HTML", async () => {
  const { container } = render(<TexteEnLigne texte={latex`$\frac{1}{2$ et $\href{javascript:alert(1)}{x}$`} />);
  await expect.poll(() => container.querySelector(".katex"), { timeout: 5000 }).toBeTruthy();
  expect(container.textContent).toContain("1");
  expect(container.querySelector("a")).toBeNull();
});
