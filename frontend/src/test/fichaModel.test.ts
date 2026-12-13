import { readFileSync } from "node:fs";
import { join } from "node:path";

// Issue 893: as fichas do aluno e do professor usam o modelo `RecordPage`; nenhuma monta cabeçalho, abas nem "⋯" por conta própria.
const TELAS = ["features/students/StudentRecordPanel.tsx", "features/teachers/TeacherPanel.tsx"];
const PROIBIDOS = ["@/components/ui/page-header", "@/components/ui/tabs", "@/components/query/RowMenu"];

// Módulos importados como valor (`import type` não conta).
const valores = (codigo: string) => [...codigo.matchAll(/import\s+(type\s+)?[^;]*?\s+from\s+["']([^"']+)["']/g)].filter((m) => !m[1]).map((m) => m[2]);

describe("modelo de Ficha (issue 893)", () => {
  it.each(TELAS)("CA1: %s importa RecordPage e não importa PageHeader, Tabs nem RowMenu direto", (tela) => {
    const imports = valores(readFileSync(join(process.cwd(), "src", tela), "utf8"));
    expect(imports).toContain("@/components/record/RecordPage");
    expect(imports.filter((m) => PROIBIDOS.includes(m))).toEqual([]);
  });
});
