import raw from "./novidades.json";
import { hasUnseen, latestDate, newsContent, parseContent } from "./content";

const note = (id: string, date: string) => ({ id, date, area: "home", title: id, text: "texto" });

describe("conteúdo de Novidades", () => {
  it("CA6: o arquivo real valida (ids únicos, data válida, área conhecida) e as notas estão da mais recente para a mais antiga", () => {
    expect(() => parseContent(raw)).not.toThrow();
    const dates = raw.novidades.map((n) => n.date);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(newsContent.novidades.length).toBeGreaterThan(0);
  });

  it("CA6: rejeita id repetido entre as listas, data inválida e área desconhecida", () => {
    const up = { id: "x", area: "home", title: "t", text: "t" };
    expect(() => parseContent({ novidades: [note("x", "2026-01-01")], emBreve: [up] })).toThrow();
    expect(() => parseContent({ novidades: [note("a", "2026-02-30")], emBreve: [] })).toThrow();
    expect(() => parseContent({ novidades: [], emBreve: [{ ...up, area: "inexistente" }] })).toThrow();
    expect(() => parseContent({ novidades: [], emBreve: [{ ...up, area: "other" }] })).not.toThrow();
    expect(() => parseContent(null)).toThrow();
  });

  it("ordena as notas da mais recente para a mais antiga", () => {
    const c = parseContent({ novidades: [note("a", "2026-01-01"), note("c", "2026-03-01"), note("b", "2026-02-01")], emBreve: [] });
    expect(c.novidades.map((n) => n.id)).toEqual(["c", "b", "a"]);
    expect(latestDate(c)).toBe("2026-03-01");
  });

  it("CA9: ponto sem marca ou com marca anterior; sem ponto com marca igual ou posterior; nota nova faz voltar", () => {
    const c = parseContent({ novidades: [note("a", "2026-03-01")], emBreve: [] });
    expect(hasUnseen(c, null)).toBe(true);
    expect(hasUnseen(c, undefined)).toBe(true);
    expect(hasUnseen(c, "2026-02-28")).toBe(true);
    expect(hasUnseen(c, "2026-03-01")).toBe(false);
    expect(hasUnseen(c, "2026-04-01")).toBe(false);
    const newer = parseContent({ novidades: [note("a", "2026-03-01"), note("b", "2026-03-02")], emBreve: [] });
    expect(hasUnseen(newer, "2026-03-01")).toBe(true);
    expect(hasUnseen(parseContent({ novidades: [], emBreve: [] }), null)).toBe(false);
  });
});
