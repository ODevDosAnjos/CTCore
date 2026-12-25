import { renderToStaticMarkup } from "react-dom/server";
import documentoInline from "./documento.inline.js?raw";
import { Termos } from "./Termos";

// RF-PNL-07 (CA7): a página pronta mostra a versão 1; o script troca pela versão do painel e, sem API, não muda nada.
const ctx = { dev: false, appUrl: "https://app.example", siteUrl: "https://site.example" };
const run = async (answer: () => Promise<unknown>) => {
  document.body.innerHTML = renderToStaticMarkup(<Termos ctx={ctx} />);
  const fetch = vi.fn(answer);
  new Function("fetch", "window", documentoInline)(fetch, { fetch });
  await new Promise((r) => setTimeout(r));
  return fetch;
};

describe("Documento do site (RF-PNL-07)", () => {
  it("CA7: versão 2 troca o número, a data e as seções, sempre como texto", async () => {
    const fetch = await run(async () => ({ ok: true, json: async () => ({ version: 2, publishedAt: "2026-12-20T15:00:00Z", body: "## Novo título\n\n<b>Novo texto</b>" }) }));
    expect(fetch).toHaveBeenCalledWith("https://app.example/api/v1/public/documents/TERMS", { credentials: "omit" });
    expect(document.body.textContent).toContain("Versão 2 · em vigor desde 20/12/2026");
    expect([...document.querySelectorAll("section h2")].map((h) => h.textContent)).toEqual(["Novo título"]);
    expect(document.querySelector("section p")!.textContent).toBe("<b>Novo texto</b>");
  });

  it("CA7: com a API fora do ar fica o texto pronto", async () => {
    await run(async () => Promise.reject(new Error("fora")));
    expect(document.body.textContent).toContain("Versão 1 · em vigor desde 01/09/2026");
    expect(document.querySelectorAll("section")).toHaveLength(4);
  });
});
