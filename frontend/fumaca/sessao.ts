import { createHmac } from "node:crypto";
import { existsSync } from "node:fs";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { expect } from "@playwright/test";

// Contas fictícias do seed (README, "Dados fictícios"); valem só no banco local e no de homologação.
export const CONTAS = {
  coordenador: ["coordenador@ctcore.test", "coordenador123"],
  admin: ["admin@ctcore.test", "admin123"],
  professor: ["professor@ctcore.test", "professor123"],
  aluno: ["aluno@ctcore.test", "aluno123"],
  responsavel: ["responsavel@ctcore.test", "responsavel123"],
  multiplo: ["multiplo@ctcore.test", "multiplo123"],
  dono: ["dono@ctcore.test", "admin123"],
  suporte: ["suporte@ctcore.test", "admin123"],
} as const;
export type Perfil = keyof typeof CONTAS;
export const PERFIS = Object.keys(CONTAS) as Perfil[];

/** Código TOTP (RFC 6238) de um segredo em base32. */
function codigoTotp(segredo: string) {
  const bits = [...segredo].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const chave = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const passo = Buffer.alloc(8);
  passo.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const h = createHmac("sha1", chave).update(passo).digest();
  return String((h.readUInt32BE(h[h.length - 1] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** Entra pela tela de login, como a pessoa entraria. */
export async function entrarPelaTela(page: Page, email: string, senha: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

async function login(page: Page, perfil: Perfil) {
  const [email, senha] = CONTAS[perfil];
  await entrarPelaTela(page, email, senha);
  if (perfil === "coordenador") {
    // O segredo é o público de teste (README); a tela envia sozinha ao completar os 6 números.
    await page.getByLabel("Código", { exact: true }).fill(codigoTotp("MN2GG33SMUWXGZLFMQWTEZTBFV2GK43U"));
  }
  if (perfil === "multiplo") {
    await expect(page.getByRole("heading", { name: "Onde você quer entrar?" })).toBeVisible();
    await page.getByRole("button", { name: /Aluno/ }).click();
  }
  await expect(page).not.toHaveURL(/\/entrar/);
  if (perfil === "dono" || perfil === "suporte") {
    // A equipe da plataforma só usa o painel com as duas etapas, e o seed a deixa sem.
    await expect(page.getByRole("heading", { name: "Ative as duas etapas para continuar" })).toBeVisible();
    const { secret } = (await chamar(page, "POST", "/auth/two-factor/setup")).corpo as { secret: string };
    expect((await chamar(page, "POST", "/auth/two-factor/enable", { code: codigoTotp(secret) })).status).toBe(200);
    await page.reload();
  }
  await page.waitForLoadState("networkidle");
  if (await page.getByRole("heading", { name: "Termo de Matrícula" }).isVisible()) {
    for (const aceite of await page.getByRole("checkbox", { name: /^Li e aceito/ }).all()) await aceite.check();
    await page.getByRole("button", { name: "Aceitar e Continuar" }).click();
    await expect(page.getByRole("heading", { name: "Termo de Matrícula" })).toBeHidden();
  }
  await expect(page.locator("h1").first()).toBeVisible();
}

/** Contexto já dentro do sistema. O primeiro teste de cada perfil entra pela tela; os outros reusam a sessão (o código das duas etapas vale uma vez). */
export async function abrir(browser: Browser, perfil: Perfil, antes?: (page: Page) => void): Promise<{ context: BrowserContext; page: Page }> {
  const guardado = `.fumaca/sessao-${perfil}.json`;
  const existe = existsSync(guardado);
  const context = await browser.newContext(existe ? { storageState: guardado } : {});
  const page = await context.newPage();
  antes?.(page);
  if (existe) await page.goto("/");
  else {
    await login(page, perfil);
    await context.storageState({ path: guardado });
  }
  await page.waitForLoadState("networkidle");
  return { context, page };
}

export const dia = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
/** Aulas, eventos ou recessos de 30 dias atrás a 60 à frente (a Agenda aceita até 31 dias por consulta). */
export async function daAgenda(ler: (caminho: string) => Promise<Record<string, { id: string }[]>>, campo: "lessons" | "events" | "noClassDays") {
  const partes = [];
  for (const de of [0, 30, -30]) partes.push(...(await ler(`/agenda?from=${dia(de)}&to=${dia(de + 29)}`))[campo]);
  return partes;
}

export interface Resposta {
  status: number;
  corpo: unknown;
}
/** Chama a API de dentro da página, com a sessão e o token dela. `corpo` é undefined quando não veio JSON. */
export async function chamar(page: Page, metodo: string, caminho: string, envio?: unknown): Promise<Resposta> {
  const xsrf = (await page.context().cookies()).find((c) => c.name === "XSRF-TOKEN")?.value ?? "";
  return page.evaluate(
    async ([m, c, x, e]) => {
      const r = await fetch(`/api/v1${c}`, { method: m, headers: { "X-XSRF-TOKEN": decodeURIComponent(x), ...(e && { "Content-Type": "application/json" }) }, body: e || undefined });
      const json = (r.headers.get("content-type") ?? "").includes("json");
      return { status: r.status, corpo: json ? await r.json() : (await r.arrayBuffer(), undefined) };
    },
    [metodo, caminho, xsrf, envio === undefined ? "" : JSON.stringify(envio)] as const,
  );
}
