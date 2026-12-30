import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import ptBR from "@/i18n/pt-BR.json";

// Issue 114, CA8 (R9): toda ação gravada pelo servidor tem texto na auditoria (ou no histórico da ficha, que ela reaproveita).
const java = join(__dirname, "..", "..", "..", "backend", "src", "main", "java");
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : n.endsWith(".java") ? [join(dir, n)] : []));
const texts: Record<string, string> = { ...ptBR.students.record.history.actions, ...ptBR.audit.actions };

// Textos com ponto que não são ação (chaves de configuração, de e-mail e de campo, endereço, tabela, mensagens e nomes de arquivo); alias de SQL tem até 2 letras.
const NOT_PREFIXES = ["ctcore", "mail", "auth", "http", "guardians", "origin", "reminders", "remuneration", "administrator", "settings", "app", "spring", "host", "public", "ctcore_meta", "sms", "lesson-canceled", "class-changed", "class-closed", "meus-dados-ctcore", "dados-do-aluno-ctcore"];
const NOT_ACTIONS = ["notification.urgent"];
// Montadas em tempo de execução ("payment_attempt." + situação): o teste não as lê no fonte.
const DYNAMIC = ["approved", "refunded", "disputed", "charged_back", "expired", "refused"].map((s) => `payment_attempt.${s}`);

export function missing(actions: string[], has: (key: string) => boolean) {
  return actions.filter((a) => !has(a.replaceAll(".", "_")));
}

describe("auditoria: toda ação gravada tem texto (CA8)", () => {
  const actions = [
    ...new Set([
      ...files(java)
        .flatMap((f) => readFileSync(f, "utf8").match(/"[a-z][a-z_-]{2,}(\.[a-z_-]+)+"/g) ?? [])
        .map((a) => a.slice(1, -1))
        .filter((a) => !NOT_PREFIXES.includes(a.split(".")[0]) && !NOT_ACTIONS.includes(a)),
      ...DYNAMIC,
    ]),
  ];

  it("lê ação com hífen no fonte do servidor", () => {
    expect(actions).toEqual(expect.arrayContaining(["image-use.granted", "image-use.revoked", "platform-document.accepted"]));
  });

  it("ação do servidor sem texto reprova", () => {
    expect(actions.length).toBeGreaterThan(150);
    expect(missing(actions, (k) => k in texts)).toEqual([]);
  });

  it("caso negativo: ação nova sem texto é pega", () => {
    expect(missing(["student.nova", "student.created"], (k) => k in texts)).toEqual(["student.nova"]);
  });

  it("caso negativo: ação nova com hífen sem texto é pega", () => {
    expect(missing(["image-use.nova", "image-use.granted"], (k) => k in texts)).toEqual(["image-use.nova"]);
  });
});
