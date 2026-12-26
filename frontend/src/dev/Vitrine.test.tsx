import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import Vitrine from "./Vitrine";

describe("Vitrine (CA23)", () => {
  it.each([
    ["claro", false],
    ["escuro", true],
  ])("sem violações no axe com o aparelho no tema %s, e mostra os dois temas", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const { container } = render(<Vitrine />);
    expect(container.querySelector("[data-vitrine]")).not.toBeNull();
    expect(container.querySelector(".dark")).not.toBeNull();
    expect(screen.getAllByRole("button", { name: "primary" })).toHaveLength(2);
    expect(screen.getAllByRole("heading", { name: /^Movimento/ })).toHaveLength(2);
    expect(container.querySelectorAll("[data-skeleton]")).toHaveLength(6);
    expect((await axeViolations(container)).map((v) => v.id + v.nodes.map((n) => n.html.slice(0, 90)).join("|"))).toEqual([]);
  });

  // RNF-60 R1: componente base novo precisa entrar na vitrine.
  it("CA1: todo componente exportado de components/ui aparece na Vitrine.tsx", () => {
    // Dispensado: TOAST_MS é constante.
    const dispensados = ["TOAST_MS"];
    const dir = join(process.cwd(), "src/components/ui");
    const vitrine = readFileSync(join(process.cwd(), "src/dev/Vitrine.tsx"), "utf8");
    const faltam = readdirSync(dir)
      .filter((f) => /\.tsx$/.test(f) && !/\.test\.tsx$/.test(f))
      .flatMap((f) => [...readFileSync(join(dir, f), "utf8").matchAll(/^export (?:function|const) ([A-Z]\w*)/gm)].map((m) => m[1]))
      .filter((n) => !dispensados.includes(n) && !new RegExp(`\\b${n}\\b`).test(vitrine));
    expect(faltam).toEqual([]);
  });
});
