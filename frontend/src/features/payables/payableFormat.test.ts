import { amountText, categoryName, monthRange, payableActions } from "./payableFormat";
import { fetchPayables } from "./usePayables";
import { server } from "@/mocks/server";
import { http, HttpResponse } from "msw";

const t = (k: string) => ({ "payables.toConfirm": "A confirmar", "payables.categories.RENT": "Aluguel", "payables.categories.TEACHER_PAY": "Pagamento de Professor" })[k] ?? k;

describe("payableFormat (RF-CPG-02)", () => {
  it("monthRange: primeiro e último dia do mês pela data da unidade, na virada de mês e em fevereiro", () => {
    expect(monthRange(() => new Date("2026-12-15T15:00:00Z"))).toEqual(["2026-12-01", "2026-12-31"]);
    // 01/01/2027 00:30 em UTC ainda é 31/12 em São Paulo
    expect(monthRange(() => new Date("2027-01-01T00:30:00Z"))).toEqual(["2026-12-01", "2026-12-31"]);
    expect(monthRange(() => new Date("2028-02-10T12:00:00Z"))).toEqual(["2028-02-01", "2028-02-29"]);
  });

  it("categoryName: Outro mostra o texto, professor vai junto", () => {
    expect(categoryName(t, { category: "OTHER", categoryText: "Cartório", teacherName: null })).toBe("Cartório");
    expect(categoryName(t, { category: "TEACHER_PAY", categoryText: null, teacherName: "Rui" })).toBe("Pagamento de Professor · Rui");
    expect(categoryName(t, { category: "RENT", categoryText: null, teacherName: null })).toBe("Aluguel");
  });

  it("amountText: valor ou A confirmar", () => {
    expect(amountText(t, { amountCents: 150000 })).toBe("R$ 1.500,00");
    expect(amountText(t, { amountCents: null })).toBe("A confirmar");
  });

  it("payableActions: regra de cada situação (D6)", () => {
    expect(payableActions({ status: "PAYABLE", amountCents: 1, recurrenceActive: false })).toEqual({ pay: true, undo: false, confirm: false, edit: true, cancel: true, stop: false });
    expect(payableActions({ status: "OVERDUE", amountCents: null, recurrenceActive: true })).toEqual({ pay: false, undo: false, confirm: true, edit: true, cancel: true, stop: true });
    expect(payableActions({ status: "PAID", amountCents: 1, recurrenceActive: true })).toEqual({ pay: false, undo: true, confirm: false, edit: false, cancel: false, stop: true });
    expect(payableActions({ status: "CANCELED", amountCents: 1, recurrenceActive: false })).toEqual({ pay: false, undo: false, confirm: false, edit: false, cancel: false, stop: false });
  });

  it("fetchPayables: aba, período do vencimento e total do filtro vão como o contrato pede", async () => {
    let seen: URLSearchParams | undefined;
    server.use(
      http.get("/api/v1/payables", ({ request }) => {
        seen = new URL(request.url).searchParams;
        return HttpResponse.json({ items: [], page: 1, size: 25, total: 0, counts: { payable: 1, overdue: 2, paidThisMonth: 3, all: 6 }, totalCents: 777 });
      }),
    );
    const page = await fetchPayables({ q: "", pagina: 2, ordem: "", tamanho: 50, filtros: { view: "PAID", from: "2026-12-01", to: "2026-12-07", category: "RENT,WATER" } }, "u1", () => new Date("2026-12-15T15:00:00Z"));
    expect(Object.fromEntries(seen!)).toEqual({ page: "2", size: "50", status: "PAID", paidFrom: "2026-12-01", paidTo: "2026-12-31", dueFrom: "2026-12-01", dueTo: "2026-12-07", category: "RENT,WATER", unitId: "u1" });
    expect(page.counts).toEqual({ payable: 1, overdue: 2, paidThisMonth: 3, all: 6, totalCents: 777 });
    await fetchPayables({ q: "", pagina: 1, ordem: "", tamanho: 25, filtros: { view: "ALL" } });
    expect(seen!.has("status")).toBe(false);
  });
});
