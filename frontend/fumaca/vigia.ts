import { test, type Page, type Response } from "@playwright/test";
import { conferir } from "./contrato";

// Recusas que são regra do sistema, não defeito.
const REGRAS: { metodo: string; caminho: RegExp; status: number }[] = [
  { metodo: "GET", caminho: /^\/auth\/session$/, status: 401 }, // antes do login
  { metodo: "GET", caminho: /^\/postal-codes\//, status: 404 }, // o CEP simulado só conhece alguns
];

/**
 * Defeito sem issue ainda: o servidor troca o XSRF-TOKEN a cada resposta, e a escrita feita junto com leituras leva um token já trocado e recebe 403, ao acaso.
 * Só esse caso é tolerado (cookie e cabeçalho diferentes no mesmo pedido); a exceção em fluxos.fumaca.ts reprova quando o servidor parar de trocar. Apagar junto.
 */
async function tokenTrocado(r: Response) {
  if (r.status() !== 403 || r.request().method() === "GET") return false;
  const h = await r.request().allHeaders();
  return !!h["x-xsrf-token"] && !(h.cookie ?? "").includes(`XSRF-TOKEN=${h["x-xsrf-token"]}`);
}

/** Espera a tela parar de falar com a API. O "networkidle" do Playwright só vale para a carga da página, não para o que um clique pede. */
export async function quieta(page: Page) {
  await page.waitForLoadState("networkidle");
  const emCurso = new Set<unknown>();
  let ultimo = Date.now();
  const abre = (q: { url(): string }) => q.url().includes("/api/v1/") && (emCurso.add(q), (ultimo = Date.now()));
  const fecha = (q: unknown) => emCurso.delete(q) && (ultimo = Date.now());
  page.on("request", abre).on("requestfinished", fecha).on("requestfailed", fecha);
  while (emCurso.size || Date.now() - ultimo < 200) await page.waitForTimeout(50);
  page.off("request", abre).off("requestfinished", fecha).off("requestfailed", fecha);
}

/** Guarda o que a tela pediu à API e os erros de JavaScript; `problemas()` devolve o que não devia ter acontecido desde a última chamada. */
export function vigiar(page: Page) {
  let achados: string[] = [];
  let pendentes: Promise<void>[] = [];
  page.on("pageerror", (e) => achados.push(`erro de JavaScript: ${e.message}`));
  page.on("response", (r) => {
    const url = new URL(r.url());
    if (!url.pathname.startsWith("/api/v1/")) return;
    const metodo = r.request().method(), caminho = url.pathname.slice("/api/v1".length), status = r.status();
    const recusa = status >= 400 && !REGRAS.some((x) => x.metodo === metodo && x.status === status && x.caminho.test(caminho));
    if (recusa) pendentes.push(tokenTrocado(r).then((sim) => void (sim || achados.push(`${metodo} ${caminho}${url.search} respondeu ${status}`))));
    const json = (r.headers()["content-type"] ?? "").includes("json");
    pendentes.push(
      (json ? r.json() : Promise.resolve(undefined)).then(
        (corpo) => void achados.push(...conferir(metodo, caminho, status, corpo)),
        () => undefined, // a página saiu antes de o corpo chegar
      ),
    );
  });
  return {
    async problemas() {
      await Promise.all(pendentes);
      const vistos = [...new Set(achados)];
      achados = [];
      pendentes = [];
      return vistos;
    },
  };
}

/**
 * Defeito conhecido, com a issue que o corrige. `medir` devolve o que o sistema faz: igual a `hoje`, segue e fica anotado no relatório;
 * igual a `certo`, reprova, para a exceção ser apagada com a correção; qualquer outra coisa é defeito novo e também reprova.
 */
export async function excecao<T>(issue: string, motivo: string, { hoje, certo, medir }: { hoje: T; certo: T; medir: () => Promise<T> }) {
  const visto = await medir();
  if (visto === certo) throw new Error(`A exceção da ${issue} não é mais necessária: apague-a e deixe a conferência direta (${motivo}).`);
  if (visto !== hoje) throw new Error(`${issue} (${motivo}): esperava ${String(hoje)} até a correção, ou ${String(certo)} depois dela, e veio ${String(visto)}.`);
  test.info().annotations.push({ type: `exceção ${issue}`, description: motivo });
  console.log(`  exceção ${issue}: ${motivo}`);
}
