import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ptBR from "@/i18n/pt-BR.json";
import { flatten, type Tree } from "@/i18n/textRules";

// RNF-42 (issue 898): o WhatsApp saiu do código. Nada de campo, canal, botão, link wa.me ou grupo de turma na gestão, no portal, no contrato, nos dados de exemplo nem nos textos de tela.
const root = join(__dirname, "..", "..", "..");
const PATTERN = /whatsapp|wa\.me|api\.whatsapp|group_link|groupLink/i;
const SKIP_DIRS = new Set(["node_modules", "db"]); // "db" é backend/src/main/resources/db/migration: histórico imutável do Flyway
const SOURCE = /\.(ts|tsx|java|sql|yaml|yml|json|properties)$/;

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? (SKIP_DIRS.has(n) ? [] : walk(p)) : [p];
  });

export function offenders(files: string[], read: (f: string) => string) {
  return files.filter((f) => SOURCE.test(f) && !/\.test\.tsx?$/.test(f) && PATTERN.test(read(f)));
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

  it("caso negativo: arquivo com o termo é pego e o teste de ausência (*.test.*) não", () => {
    const texts: Record<string, string> = { "a/Novo.tsx": 'href="https://wa.me/55"', "a/Ok.tsx": "nada", "a/Ok.test.tsx": "queryByText(/WhatsApp/)", "a/Campo.java": "String groupLink;" };
    expect(offenders(Object.keys(texts), (f) => texts[f])).toEqual(["a/Novo.tsx", "a/Campo.java"]);
  });
});

// RNF-42: o SMS também saiu. Sobram só os rótulos do histórico antigo de avisos e o alerta das duas etapas. A lista só diminui.
const SMS_TEXTS = [
  "charges.overdue.channel.SMS",
  "charges.overdue.reason.SMS_LIMIT",
  "charges.reminder.channel.SMS",
  "charges.reminder.status.SMS_LIMIT",
  "twoFactor.setup.warning",
];

describe("sem SMS (RNF-42)", () => {
  it("nenhum texto de tela cita SMS fora do histórico antigo e do alerta das duas etapas", () => {
    const hits = Object.entries(flatten(ptBR as Tree)).filter(([, v]) => /\bsms\b/i.test(v)).map(([k]) => k);
    expect(hits.sort()).toEqual(SMS_TEXTS);
  });

  it("nenhum arquivo do servidor cita SmsSender nem a tabela sms_log", () => {
    const server = scanned.filter((f) => f.startsWith("backend/src/main/"));
    expect(server.length).toBeGreaterThan(100);
    expect(server.filter((f) => /SmsSender|sms_log/.test(readFileSync(join(root, f), "utf8")))).toEqual([]);
  });
});
