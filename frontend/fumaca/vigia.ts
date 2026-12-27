import { test, type Page } from "@playwright/test";
import { conferir } from "./contrato";

// Recusas que são regra do sistema, não defeito.
const REGRAS: { metodo: string; caminho: RegExp; status: number }[] = [
  { metodo: "GET", caminho: /^\/auth\/session$/, status: 401 }, // antes do login
  { metodo: "GET", caminho: /^\/postal-codes\//, status: 404 }, // o CEP simulado só conhece alguns
];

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
  // O corpo de uma resposta interrompida por outra carga da página nunca chega nem falha: sem isto, `problemas()` esperaria para sempre (#1247).
  let sair!: () => void;
  let saiu = new Promise<undefined>((ok) => (sair = () => ok(undefined)));
  page.on("request", (q) => {
    if (!q.isNavigationRequest() || q.frame() !== page.mainFrame()) return;
    sair();
    saiu = new Promise((ok) => (sair = () => ok(undefined)));
  });
  page.on("pageerror", (e) => achados.push(`erro de JavaScript: ${e.message}`));
  page.on("response", (r) => {
    const url = new URL(r.url());
    if (!url.pathname.startsWith("/api/v1/")) return;
    const metodo = r.request().method(), caminho = url.pathname.slice("/api/v1".length), status = r.status();
    const recusa = status >= 400 && !REGRAS.some((x) => x.metodo === metodo && x.status === status && x.caminho.test(caminho));
    if (recusa) achados.push(`${metodo} ${caminho}${url.search} respondeu ${status}`);
    const json = (r.headers()["content-type"] ?? "").includes("json");
    pendentes.push(
      Promise.race([
        (json ? r.json() : Promise.resolve(undefined)).then(
          (corpo) => void achados.push(...conferir(metodo, caminho, status, corpo)),
          () => undefined, // a página saiu antes de o corpo chegar
        ),
        saiu,
      ]),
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
