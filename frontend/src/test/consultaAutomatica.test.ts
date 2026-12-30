import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// RN-ACE-19 (issue 1198): consulta por relógio não é uso e não pode segurar a sessão. O servidor a reconhece pela rota, na lista `POLLED` de
// `SessionService.java`. Consulta nova por relógio: ponha a rota lá e só então o arquivo aqui.
const conhecidos = [
  "features/notifications/useNotifications.ts",
  "features/payments/PayByLinkPage.tsx", // issue 1290: volta da página do provedor
  "features/portal/usePaymentReturn.ts",
  "features/portal/usePortalShell.ts",
  "features/signup/useSignup.ts", // público, sem sessão
];
const relogio = /\bsetInterval\(|\brefetchInterval\b/;

const raiz = join(process.cwd(), "src");
const arquivos = (readdirSync(raiz, { recursive: true }) as string[])
  .map((f) => f.replaceAll("\\", "/"))
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.startsWith("test/"));

describe("RN-ACE-19: consulta automática não segura a sessão", () => {
  it("só estes arquivos consultam por relógio, e as rotas deles estão na lista do servidor", () => {
    expect(arquivos.filter((f) => relogio.test(readFileSync(join(raiz, f), "utf8"))).sort()).toEqual(conhecidos);
  });
});
