import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import ptBR from "@/i18n/pt-BR.json";
import { AREAS, MATRIX, sealOf, teacherKeyOf } from "./permissionMatrix";

const lines = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8").split(/\r?\n/);

// CSV do back-end: permission,COORDINATOR,ADMINISTRATOR,TEACHER
const csv = lines("../backend/src/test/resources/permission-table.csv")
  .slice(1)
  .filter(Boolean)
  .map((l) => l.split(","));

// Tabela "Permissões" de 02, achada pelo cabeçalho (não por número de linha): [Área / ação, Coordenador, Administrador, Professor]
const spec = (() => {
  const all = lines("../docs/especificacao/02-contas-e-acesso.md");
  const head = all.findIndex((l) => l.startsWith("| Área / ação |"));
  const body = all.slice(head + 2);
  return body.slice(0, body.findIndex((l) => !l.startsWith("|"))).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
})();

const t = ptBR.permissionsTable;
const rows = t.rows as Record<string, { label: string }>;

// Especificação 02 já à frente do código (#888). Apagar a entrada quando a issue entrar:
const AGUARDA: Record<string, string> = {};

describe("permissionMatrix", () => {
  it("CA1: 31 linhas na ordem de 02, cada rótulo igual à primeira coluna sem o trecho entre parênteses, sem studentsFull", () => {
    expect(spec).toHaveLength(31);
    const norm = (x: string) => x.toLowerCase().replace(/[“”]/g, "\"");
    expect(MATRIX.map((r) => norm(rows[r.id]?.label))).toEqual(
      spec.map(([label], i) => (MATRIX[i].id in AGUARDA ? norm(rows[MATRIX[i].id].label) : label.replace(/\s*\([^)]*\)/g, "").trim().toLowerCase())),
    );
    expect(MATRIX.some((r) => r.id === "studentsFull")).toBe(false);
  });

  it("CA2: as chaves, na ordem, são as permissões do CSV e os níveis/escopos batem", () => {
    expect(MATRIX.map((r) => [r.key, ...r.grants])).toEqual(csv);
  });

  it("CA3: o Professor tem * em 02 se e só se o nível no CSV tem chave", () => {
    MATRIX.forEach((r, i) => {
      if (!(r.id in AGUARDA)) expect(spec[i][3].includes("*"), r.id).toBe(teacherKeyOf(r.grants[2]) !== null);
    });
  });

  it("RN-ACE-32: o Administrador tem \"se liberado\" em 02 se e só se o nível no CSV tem chave", () => {
    MATRIX.forEach((r, i) => expect(spec[i][2].includes("(se liberado)"), r.id).toBe(r.grants[1].includes("@")));
    expect(MATRIX.filter((r) => r.grants[1].includes("@")).map((r) => r.key)).toEqual(["REFUND", "CHARGE_CANCEL", "REVENUE"]);
  });

  it("D3: selo pelo nível e escopo", () => {
    expect(sealOf("FULL/UNITS@refund")).toBe("units");
    expect(["FULL/ALL", "FULL/UNITS", "FULL/CLASSES#4", "OWN/CLASSES", "READ/ALL", "READ/CLASSES#2", "NONE", "NOTICE/ALL"].map(sealOf)).toEqual([
      "all",
      "units",
      "classes",
      "classes",
      "read",
      "read",
      "none",
      "none",
    ]);
    expect(teacherKeyOf("FULL/CLASSES#4")).toBe("studentRecord");
    expect(teacherKeyOf("FULL/CLASSES#1")).toBe("agendaEdit");
    expect(teacherKeyOf("FULL/CLASSES")).toBeNull();
  });

  it("CA4: selos e complementos das linhas citadas", () => {
    const seals = (id: string) => MATRIX.find((r) => r.id === id)!.grants.map((g) => t.seals[sealOf(g)]);
    expect(seals("staffUsers")).toEqual(["Tudo", "Não Acessa", "Não Acessa"]);
    expect(seals("orgSettings")).toEqual(["Tudo", "Só Consulta", "Não Acessa"]);
    expect(seals("agendaView")).toEqual(["Tudo", "Na Sua Academia", "Nas Turmas Dele"]);
    expect(seals("subscription")[1]).toBe("Não Acessa");
    expect(t.notes.subscription.ADMINISTRATOR).toBe("só a faixa de aviso");
    expect(seals("reports")[2]).toBe("Nas Turmas Dele");
    expect(t.notes.reports.TEACHER).toBe("só o próprio resumo");
  });

  it("CA5: toda linha está numa das seis áreas, e toda área tem linha", () => {
    expect(AREAS.map((a) => t.areas[a])).toEqual(["Alunos", "Financeiro", "Operação", "Comunicação", "Pessoas", "Configurações"]);
    for (const a of AREAS) expect(MATRIX.some((r) => r.area === a), a).toBe(true);
  });
});
