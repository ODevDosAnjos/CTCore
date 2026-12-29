import axe from "axe-core";
import { renderToStaticMarkup } from "react-dom/server";
import { Precos } from "./Precos";

// RN-SIT-03, RF-PNL-06 (issue 1146): o HTML não traz valor; o script da própria página busca o preço em vigor.
const ctx = { dev: false, appUrl: "https://app.example", siteUrl: "https://site.example" };
const ok = (corpo: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(corpo) });
const preco = () => ok({ baseCents: 20000, seatCents: 6000 });
const nunca = () => new Promise<never>(() => {});
const comNumero = /R\$\s*\d/;
const semPreco = "Preço indisponível no momento";

/** Monta a página como o build a entrega e roda os scripts que ela traz, com o `fetch` do caso. */
function montar(...respostas: (() => Promise<unknown>)[]) {
  document.body.innerHTML = `<main>${renderToStaticMarkup(<Precos ctx={ctx} />)}</main>`;
  const fetch = vi.fn(nunca as () => Promise<unknown>);
  for (const r of respostas) fetch.mockImplementationOnce(r);
  const scripts = [...document.querySelectorAll("script")].map((s) => s.textContent!);
  document.querySelectorAll("script").forEach((s) => s.remove()); // o texto dos scripts não conta como texto da tela
  scripts.forEach((s) => new Function("fetch", s)(fetch));
  return fetch;
}

const passar = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
/** O que o visitante vê: sem os blocos escondidos. */
function visivel() {
  const copia = document.body.cloneNode(true) as HTMLElement;
  copia.querySelectorAll("[hidden], noscript").forEach((e) => e.remove());
  return copia.textContent!;
}
const tentar = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Tentar de novo")!;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("Preços do site (RN-SIT-03, RF-PNL-06)", () => {
  it("o HTML pronto não traz valor nem estado aberto; sem JavaScript, aponta o suporte", () => {
    const html = renderToStaticMarkup(<Precos ctx={ctx} />);
    document.body.innerHTML = html;
    expect(html).not.toMatch(comNumero);
    expect(visivel()).not.toMatch(/Carregando|indisponível|Tentar de novo/);
    expect(html).toContain("<noscript>");
    expect(html.slice(html.indexOf("<noscript>"), html.indexOf("</noscript>"))).toContain("mailto:suporte@ctcore.com.br");
  });

  it("pede o preço ao app, sem credenciais, e mostra o que o servidor devolver", async () => {
    let responder!: () => void;
    const fetch = montar(() => new Promise((r) => (responder = () => r(preco()))));
    expect(fetch).toHaveBeenCalledExactlyOnceWith("https://app.example/api/v1/public/prices", { credentials: "omit" });
    expect(visivel()).toContain("Carregando o preço…");
    expect(visivel()).not.toMatch(comNumero);

    responder();
    await passar();
    expect(visivel()).toMatch(/R\$\s200,00 por mês/);
    expect(visivel()).toMatch(/R\$\s60,00 por vaga, por mês/);
    expect(visivel()).not.toMatch(/Carregando|indisponível|Tentar de novo/);
    await passar(10_000); // o prazo vencido não desfaz o preço já mostrado
    expect(visivel()).toMatch(/R\$\s200,00/);
  });

  it("vaga sem custo aparece como zero", async () => {
    montar(() => ok({ baseCents: 15000, seatCents: 0 }));
    await passar();
    expect(visivel()).toMatch(/R\$\s0,00 por vaga/);
  });

  it.each([
    ["rede fora", () => Promise.reject(new Error("fora"))],
    ["erro do servidor", () => Promise.resolve({ ok: false, json: () => Promise.resolve({ baseCents: 15000, seatCents: 5000 }) })],
    ["corpo que não é JSON", () => Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError("html")) })],
    ["corpo nulo", () => ok(null)],
    ["sem a vaga", () => ok({ baseCents: 15000 })],
    ["base zero", () => ok({ baseCents: 0, seatCents: 5000 })],
    ["vaga negativa", () => ok({ baseCents: 15000, seatCents: -1 })],
    ["valor em texto", () => ok({ baseCents: "15000", seatCents: 5000 })],
    ["centavo quebrado", () => ok({ baseCents: 15000.5, seatCents: 5000 })],
  ])("falha (%s): nenhum número, aviso com Tentar de novo e e-mail", async (_, resposta) => {
    montar(resposta);
    await passar();
    expect(document.body.textContent).not.toMatch(comNumero);
    expect(visivel().split(semPreco)).toHaveLength(3); // um em cada cartão
    expect(visivel()).toContain("Não foi possível carregar os preços agora.");
    expect(visivel()).toContain("suporte@ctcore.com.br");
    expect(tentar().closest("[hidden]")).toBeNull();
  });

  it("10 s sem resposta vira falha, e a resposta tardia ainda substitui", async () => {
    let responder!: () => void;
    montar(() => new Promise((r) => (responder = () => r(preco()))));
    await passar(9_999);
    expect(visivel()).toContain("Carregando o preço…");
    await passar(1);
    expect(visivel()).toContain(semPreco);
    expect(document.body.textContent).not.toMatch(comNumero);
    responder();
    await passar();
    expect(visivel()).toMatch(/R\$\s200,00/);
    expect(visivel()).not.toMatch(/indisponível|Tentar de novo/);
  });

  it("Tentar de novo pede outra vez, leva o foco aos preços e recupera", async () => {
    const fetch = montar(() => Promise.reject(new Error("fora")), preco);
    await passar();
    tentar().click();
    expect(document.activeElement).toBe(document.querySelector("[data-precos]"));
    await passar();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(visivel()).toMatch(/R\$\s200,00/);
    expect(visivel()).not.toMatch(/indisponível|Tentar de novo/);
  });

  it("o prazo da tentativa anterior não derruba a nova", async () => {
    montar(() => Promise.reject(new Error("fora")));
    await passar(5_000);
    tentar().click();
    await passar(5_000);
    expect(visivel()).toContain("Carregando o preço…");
    await passar(5_000);
    expect(visivel()).toContain(semPreco);
  });

  it("sem violações no axe carregando, com o preço e na falha", async () => {
    const violacoes = async () => {
      vi.useRealTimers();
      const r = await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } });
      return r.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`);
    };
    for (const resposta of [nunca, preco, () => Promise.reject(new Error("fora"))]) {
      montar(resposta);
      await passar();
      expect(await violacoes()).toEqual([]);
      vi.useFakeTimers();
    }
  });
});
