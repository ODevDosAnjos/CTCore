import { vi } from "vitest";
import { alertsIn, revealError } from "./revealError";

let scrolled: { id: string; options: unknown }[];
const original = Element.prototype.scrollIntoView;
beforeEach(() => {
  scrolled = [];
  // O jsdom não rola: a chamada é registrada.
  Element.prototype.scrollIntoView = vi.fn(function (this: Element, options: unknown) {
    scrolled.push({ id: this.id, options });
  }) as never;
});
afterEach(() => {
  document.body.innerHTML = "";
  Element.prototype.scrollIntoView = original;
});
const draw = (html: string) => (document.body.innerHTML = html);

describe("revealError (issue 1200, CA1 a CA4)", () => {
  it("foca e põe no meio da tela o primeiro campo com erro, na ordem da página, sem forçar rolagem animada", () => {
    draw('<input id="a"><input id="b" aria-invalid="true"><input id="c" aria-invalid="true">');
    revealError(document);
    expect(document.activeElement?.id).toBe("b");
    expect(scrolled).toEqual([{ id: "b", options: { block: "center" } }]);
  });

  it("no grupo de opções, foca a primeira opção do grupo que aponta para o erro, não a do grupo de fora", () => {
    draw(
      '<fieldset><input id="nome"><fieldset aria-describedby="unidades-erro"><input id="travada" type="checkbox" disabled><input id="centro" type="checkbox"></fieldset><p id="unidades-erro">Escolha</p></fieldset><input id="z" aria-invalid="true">',
    );
    revealError(document);
    expect(document.activeElement?.id).toBe("centro");
  });

  it("erro sem campo ligado só rola até o texto", () => {
    draw('<input id="a"><p id="valor-erro">Valor recusado</p>');
    revealError(document);
    expect(document.activeElement).toBe(document.body);
    expect(scrolled.map((s) => s.id)).toEqual(["valor-erro"]);
  });

  it("sem erro de campo, rola até o aviso novo e deixa em paz o que já estava na tela", () => {
    draw('<div id="antigo" role="alert"></div>');
    const before = alertsIn(document);
    document.body.insertAdjacentHTML("beforeend", '<div id="novo" role="alert"></div>');
    revealError(document, before);
    expect(scrolled.map((s) => s.id)).toEqual(["novo"]);
    revealError(document, alertsIn(document));
    expect(scrolled).toHaveLength(1);
  });

  it("não tira o foco da janela aberta por cima; de dentro dela, age só nela", () => {
    draw('<form id="f"><input id="atras" aria-invalid="true"></form><div role="dialog"><input id="codigo"><input id="janela" aria-invalid="true"></div>');
    document.getElementById("codigo")!.focus();
    revealError(document.getElementById("f")!);
    expect(document.activeElement?.id).toBe("codigo");
    expect(scrolled).toEqual([]);
    revealError(document);
    expect(document.activeElement?.id).toBe("janela");
  });
});
