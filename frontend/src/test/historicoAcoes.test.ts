import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import ptBR from "@/i18n/pt-BR.json";

// R3 (R9): toda ação "student.*" gravada pelo servidor tem texto no histórico da ficha ou é interna (fica só na auditoria).
const java = join(__dirname, "..", "..", "..", "backend", "src", "main", "java");
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : n.endsWith(".java") ? [join(dir, n)] : []));
const texts = ptBR.students.record.history.actions as Record<string, string>;

export function missing(actions: string[], internal: string[], has: (key: string) => boolean) {
  return actions.filter((a) => !internal.includes(a) && !has(a.replaceAll(".", "_")));
}

describe("histórico do aluno: toda ação gravada tem texto (R9)", () => {
  const sources = files(java).map((f) => readFileSync(f, "utf8"));
  const actions = [...new Set(sources.flatMap((s) => s.match(/"student\.[a-z_]+"/g) ?? []).map((a) => a.slice(1, -1)))];
  const internal = [...readFileSync(join(java, "br", "com", "ctcore", "student", "StudentRecords.java"), "utf8").matchAll(/INTERNAL_ACTIONS = List\.of\(([^)]*)\)/g)]
    .flatMap((m) => m[1].match(/student\.[a-z_]+/g) ?? []);

  it("ação do servidor sem texto e fora da lista de internos reprova", () => {
    expect(actions.length).toBeGreaterThan(10);
    expect(missing(actions, internal, (k) => k in texts)).toEqual([]);
  });

  it("a lista de internos é a do servidor e não tem texto na tela", () => {
    expect(internal).toEqual(["student.enrollment_draft_saved", "student.enrollment_draft_discarded", "student.origin_proof_purged", "student.enrollment_draft_purged"]);
    for (const a of internal) expect(texts[a.replaceAll(".", "_")], `${a} é interna: sem texto`).toBeUndefined();
  });

  it("caso negativo: ação nova sem texto é pega", () => {
    expect(missing(["student.nova", "student.created", "student.interna"], ["student.interna"], (k) => k in texts)).toEqual(["student.nova"]);
  });
});
