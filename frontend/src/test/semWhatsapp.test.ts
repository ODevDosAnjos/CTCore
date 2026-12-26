import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ptBR from "@/i18n/pt-BR.json";
import { flatten, type Tree } from "@/i18n/textRules";

// RNF-42 (issue 898): o WhatsApp saiu do código. Nada de campo, canal, botão, link wa.me ou grupo de turma na gestão, no portal, no contrato, nos dados de exemplo nem nos textos de tela.
const root = join(__dirname, "..", "..", "..");
const PATTERN = /whatsapp|wa\.me|api\.whatsapp|group_link|groupLink/i;
const SKIP_DIRS = new Set(["node_modules", "db"]); // "db" é backend/src/main/resources/db/migration: histórico imutável do Flyway
const SOURCE = /\.(ts|tsx|java|sql|yaml|yml|json|properties)$/;
// Arquivos que podem citar o assunto, com o motivo. A lista só diminui.
const EXCEPTIONS: Record<string, string> = {
  "frontend/src/test/semWhatsapp.test.ts": "este teste nomeia o que procura",
  // issue 155 (D1): o WhatsApp voltou só na aula experimental, como link wa.me, por um componente único (RNF-42).
  "frontend/src/components/WhatsAppButton.tsx": "o componente único do link",
  "frontend/src/features/trial/TrialPage.tsx": "usa o componente",
  "frontend/src/i18n/pt-BR.json": "textos da aula experimental; o teste abaixo limita as chaves",
};

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? (SKIP_DIRS.has(n) ? [] : walk(p)) : [p];
  });

export function offenders(files: string[], read: (f: string) => string) {
  return files.filter((f) => SOURCE.test(f) && !/\.test\.tsx?$/.test(f) && !(f in EXCEPTIONS) && PATTERN.test(read(f)));
}

const scanned = [
  ...walk(join(root, "frontend", "src")),
  ...walk(join(root, "backend", "src", "main")),
  ...walk(join(root, "infra", "seed")),
  join(root, "docs", "openapi.yaml"),
].map((f) => relative(root, f).replaceAll("\\", "/"));

describe("sem WhatsApp no código (RNF-42)", () => {
  it("frontend/src, backend/src/main, infra/seed e docs/openapi.yaml não citam WhatsApp, wa.me nem grupo de turma", () => {
    expect(scanned.length).toBeGreaterThan(300);
    expect(offenders(scanned, (f) => readFileSync(join(root, f), "utf8"))).toEqual([]);
  });

  it("nenhum texto de tela cita o WhatsApp fora da aula experimental", () => {
    const hits = Object.entries(flatten(ptBR as Tree)).filter(([k, v]) => /whatsapp/i.test(v) && !/^(trial\.|notifications\.types\.TRIAL_REQUEST\.)/.test(k)).map(([k]) => k);
    expect(hits).toEqual([]);
  });

  it("caso negativo: arquivo com o termo é pego e o teste de ausência (*.test.*) não", () => {
    const texts: Record<string, string> = { "a/Novo.tsx": 'href="https://wa.me/55"', "a/Ok.tsx": "nada", "a/Ok.test.tsx": "queryByText(/WhatsApp/)", "a/Campo.java": "String groupLink;" };
    expect(offenders(Object.keys(texts), (f) => texts[f])).toEqual(["a/Novo.tsx", "a/Campo.java"]);
  });

  it("a lista de exceções só tem arquivo que existe e que ainda cita o termo", () => {
    for (const f of Object.keys(EXCEPTIONS)) expect(PATTERN.test(readFileSync(join(root, f), "utf8")), f).toBe(true);
  });
});
