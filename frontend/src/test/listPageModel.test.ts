import { readFileSync } from "node:fs";
import { join } from "node:path";

// RNF-51 (issue 650): as telas de lista da gestão usam o modelo `ListPage`; nenhuma importa a tabela, a paginação, a folha de filtros nem a pílula
// direto (só os tipos, como `Column` e `Query`). As listas internas do portal e da ficha seguem com as peças antigas (D2).
const TELAS = [
  "features/students/StudentsPage.tsx",
  "features/students/StudentFilters.tsx",
  "features/teachers/TeachersPage.tsx",
  "features/teachers/TeacherFilters.tsx",
  "features/classes/ClassesPage.tsx",
  "features/classes/ClassFilters.tsx",
  "features/charges/ChargesPage.tsx",
  "features/charges/ChargeFilters.tsx",
  "features/charges/OverduePage.tsx",
  "features/plans/PlansPage.tsx",
  "features/plans/PlanFilters.tsx",
  "features/benefits/BenefitsPage.tsx",
  "features/payables/PayablesPage.tsx",
  "features/benefits/BenefitFilters.tsx",
  "features/announcements/AnnouncementsPage.tsx",
  "features/announcements/AnnouncementFilters.tsx",
  "features/portal-requests/PortalRequestsPage.tsx",
  "features/payment-proofs/PaymentProofsPage.tsx",
  "features/users/AdministratorsPage.tsx",
  "features/units/UnitsPage.tsx",
  "features/modalities/ModalitiesTab.tsx",
  "features/age-ranges/AgeRangesTab.tsx",
  "features/agenda/AgendaFilters.tsx",
];

const PROIBIDOS = ["@/components/query/DataTable", "@/components/query/FilterSheet", "@/components/query/Pagination", "@/components/query/QueryPage", "@/components/ui/pill-filter"];

// Devolve o que a linha de `import` traz de valor (não de tipo) dos módulos proibidos.
export function importsProibidos(codigo: string): string[] {
  const achados: string[] = [];
  for (const m of codigo.matchAll(/import\s+(type\s+)?([^;]*?)\s+from\s+["']([^"']+)["']/g)) {
    if (m[1] || !PROIBIDOS.includes(m[3])) continue;
    const chaves = /\{([^}]*)\}/.exec(m[2]);
    const valores = (chaves ? chaves[1].split(",") : []).map((s) => s.trim()).filter((s) => s && !s.startsWith("type "));
    const padrao = m[2].replace(/\{[^}]*\}/, "").replace(/,/g, "").trim();
    achados.push(...valores, ...(padrao ? [padrao] : []));
  }
  return achados;
}

// issue 954 CA13: a coluna de ações da linha usa o "⋯" (RowMenu); nenhum botão solto como "Editar". Única exceção: "Conferir" dos comprovantes (decisão da linha inteira + ação própria).
const BOTAO_SOLTO_PERMITIDO = ["features/payment-proofs/PaymentProofsPage.tsx"];
export function botaoSoltoNaLinha(codigo: string): boolean {
  return [...codigo.matchAll(/key: "actions"/g)].some((m) => /<Button\b|<button\b/.test(codigo.slice(m.index, m.index + 500).split(/\n[ ]{2}\];|\n[ ]{2}\},\n/)[0]));
}

describe("RNF-51: listas da gestão no modelo ListPage", () => {
  it("issue 954 CA13: nenhuma lista tem botão solto na linha (ações no menu ⋯)", () => {
    const soltos = TELAS.filter((f) => !BOTAO_SOLTO_PERMITIDO.includes(f)).filter((f) => botaoSoltoNaLinha(readFileSync(join(process.cwd(), "src", f), "utf8")));
    expect(soltos).toEqual([]);
    expect(botaoSoltoNaLinha('{ key: "actions", render: (r) => <Button>Editar</Button> }')).toBe(true);
    expect(botaoSoltoNaLinha('{ key: "actions", render: (r) => <RowMenu actions={[]} /> }')).toBe(false);
  });

  it("CA1: nenhuma tela da lista importa DataTable, QueryPage, FilterSheet, PillFilter ou paginação direto", () => {
    const achados = TELAS.flatMap((f) => importsProibidos(readFileSync(join(process.cwd(), "src", f), "utf8")).map((i) => `${f}: ${i}`));
    expect(achados).toEqual([]);
  });

  it("CA1: o teste reconhece import de valor e deixa passar import de tipo", () => {
    expect(importsProibidos('import { DataTable, type Column } from "@/components/query/DataTable";')).toEqual(["DataTable"]);
    expect(importsProibidos('import { type Column } from "@/components/query/DataTable";')).toEqual([]);
    expect(importsProibidos('import type { Page } from "@/components/query/QueryPage";')).toEqual([]);
    expect(importsProibidos('import { PillFilter } from "@/components/ui/pill-filter";')).toEqual(["PillFilter"]);
    expect(importsProibidos('import { ListPage } from "@/components/query/ListPage";')).toEqual([]);
  });
});
