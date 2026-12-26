import { readFileSync } from "node:fs";
import { join } from "node:path";
import ptBR from "@/i18n/pt-BR.json";
import { flatten, type Tree } from "@/i18n/textRules";
import { ROUTES, UNEXPECTED } from "./catalog";

type Entry = { message?: string; link?: string; steps?: Record<string, string> };
const entries = ptBR.apiErrors as Record<string, Entry>;
const backend = (path: string) => readFileSync(join(process.cwd(), "../backend/src/main", path), "utf8");

describe("catálogo de erros (CA11)", () => {
  const codes = [...backend("java/br/com/ctcore/api/error/ErrorCode.java").matchAll(/^\s{4}([A-Z_]+)\(HttpStatus/gm)].map((m) => m[1]);

  it("todo código do servidor tem mensagem e passos, ou é inesperado", () => {
    expect(codes.length).toBeGreaterThan(60);
    const missing = codes.filter((c) => !UNEXPECTED.includes(c) && !(entries[c]?.message && [2, 3].includes(Object.keys(entries[c].steps ?? {}).length)));
    expect(missing).toEqual([]);
  });

  it("não sobra entrada de código que não existe, e todo atalho tem o rótulo", () => {
    expect([...Object.keys(entries), ...UNEXPECTED, ...Object.keys(ROUTES)].filter((c) => !codes.includes(c))).toEqual([]);
    expect(Object.keys(ROUTES).filter((c) => !entries[c]?.link)).toEqual([]);
  });

  it("R10: nenhum texto de erro manda procurar na Ajuda", () => {
    const front = Object.entries(flatten(ptBR as Tree)).filter(([k]) => /error|erro/i.test(k));
    const server = backend("resources/messages.properties").split("\n");
    expect([...front.map(([, v]) => v), ...server].filter((v) => /\b(na|a) Ajuda\b/.test(v))).toEqual([]);
  });
});
