import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// CA1 (R1): `<button` solto fora de `ui/` precisa ter `hover:` no arquivo; a lista de exceções só diminui.
const SRC = join(__dirname, "..");
const EXCECOES = [
  "features/auth/PasswordFields.tsx",
  "features/auth/TwoFactorStep.tsx",
  "features/charges/ChargeCards.tsx",
  "features/charges/ChargePanel.tsx",
  "features/modalities/LevelGroups.tsx",
  "features/noClassDays/NoClassDayDialog.tsx",
  "features/payment-proofs/ProofImage.tsx",
  "features/plans/PlansPage.tsx",
  "features/portal/PortalCardPage.tsx",
  "features/portal/PortalFamilyStrip.tsx",
  "features/portal/PortalMenuRows.tsx",
  "features/portal/PortalRequestCards.tsx",
  "features/portal/PortalRequestsPage.tsx",
  "components/query/FilterMenu.tsx",
  "components/RelativeDate.tsx",
];

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "ui" ? [] : arquivos(p);
    return /\.tsx$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

describe("botão solto com hover", () => {
  const semHover = [...arquivos(join(SRC, "features")), ...arquivos(join(SRC, "components"))]
    .filter((f) => {
      const s = readFileSync(f, "utf8");
      return s.includes("<button") && !s.includes("hover:");
    })
    .map((f) => relative(SRC, f).replaceAll("\\", "/"))
    .sort();

  it("CA1: nenhum arquivo novo com <button sem hover:", () => {
    expect(semHover.filter((f) => !EXCECOES.includes(f))).toEqual([]);
  });

  it("CA1: exceção que já tem hover sai da lista", () => {
    expect(EXCECOES.filter((f) => !semHover.includes(f))).toEqual([]);
  });
});
