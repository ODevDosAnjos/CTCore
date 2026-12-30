import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { gate } from "@/test/gate";
import { currentLocation, LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { PayableDetail, UndonePayment } from "./types";

const session: SessionView = {
  account: { id: "a", email: "x@x.com", name: "Ana Souza" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
};
const old = (over: Partial<UndonePayment> = {}): UndonePayment => ({
  id: "d1", amountCents: 100000, paidOn: "2026-12-01", method: "TRANSFER", receiptUrl: "https://arquivos.example/antigo.pdf", paidBy: "Bia Admin", paidAt: "2026-12-01T15:00:00Z",
  reason: "PAID_WRONG_VALUE", reasonText: null, undoneBy: "Caio Lima", undoneAt: "2026-12-02T13:30:00Z", ...over,
});
const detail = (over: Partial<PayableDetail> = {}): PayableDetail => ({
  id: "p4", unitId: "u1", unitName: "Tijuca", description: "Tatames novos", category: "MATERIAL_EQUIPMENT", categoryText: null, teacherId: null, teacherName: null, amountCents: 120000,
  referenceAmountCents: null, dueOn: "2026-12-05", status: "PAID", kind: "ONE_TIME", observation: null, recurrenceId: null, recurrenceActive: false, paidOn: "2026-12-03", method: "PIX",
  receiptUrl: "https://arquivos.example/atual.pdf", paidBy: "Ana Souza", paidAt: "2026-12-03T18:00:00Z", cancelReason: null, cancelReasonText: null, canceledBy: null, canceledAt: null,
  createdBy: "Ana Souza", createdAt: "2026-11-30T12:00:00Z", undonePayments: [old()], ...over,
});

function setup(answer: () => Response | Promise<Response> = () => HttpResponse.json(detail()), entry = "/contas-a-pagar/p4") {
  queryClient.clear();
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Tijuca", shortName: "t" }] })),
    http.get("/api/v1/payables", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0, counts: { payable: 0, overdue: 0, paidThisMonth: 0, all: 0 }, totalCents: 0 })),
    http.get("/api/v1/payables/p4", () => answer()),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[entry]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const drawer = async () => await screen.findByRole("dialog", { name: "Tatames novos" });
const payments = async () => within(await drawer()).getAllByRole("listitem");

describe("PayablePanel (RN-CPG-07)", () => {
  it("traz a conta, o lançamento, o pagamento que vale e o desfeito, riscado, com selo, quem desfez, quando e o motivo", async () => {
    setup();
    const panel = within(await drawer());
    expect(await panel.findByText("Material e Equipamento · R$ 1.200,00 · Vence em 05/12/2026")).toBeInTheDocument();
    expect(panel.getByText("Paga")).toBeInTheDocument();
    expect(panel.getByRole("heading", { name: "Histórico" })).toBeInTheDocument();
    expect(panel.getByText("Lançada por Ana Souza em 30/11/2026")).toBeInTheDocument();
    const [current, undone] = await payments();

    const now = within(current);
    expect(now.getByText("Pago em 03/12/2026 · Pix · R$ 1.200,00").parentElement).not.toHaveClass("line-through");
    expect(now.getByText("Registrado por Ana Souza em 03/12/2026 15h00")).toBeInTheDocument();
    expect(now.getByRole("link", { name: "Ver Comprovante" })).toHaveAttribute("href", "https://arquivos.example/atual.pdf");
    expect(now.queryByText("Desfeito")).toBeNull();

    const before = within(undone);
    expect(before.getByText("Desfeito")).toBeInTheDocument();
    const struck = before.getByText("Pago em 01/12/2026 · Transferência · R$ 1.000,00").parentElement!;
    expect(struck).toHaveClass("line-through");
    expect(within(struck).getByText("Registrado por Bia Admin em 01/12/2026 12h00")).toBeInTheDocument();
    // O link, o selo e quem desfez não ficam riscados.
    const link = before.getByRole("link", { name: "Ver Comprovante" });
    expect(link).toHaveAttribute("href", "https://arquivos.example/antigo.pdf");
    expect(link).toHaveAttribute("target", "_blank");
    const why = before.getByText("Desfeito por Caio Lima em 02/12/2026 10h30 · Motivo: Valor Errado");
    for (const free of [link, why, before.getByText("Desfeito")]) expect(free.closest(".line-through")).toBeNull();
  });

  it("conta reaberta: só os desfeitos; sem comprovante não há link; Outro mostra o texto", async () => {
    setup(() => HttpResponse.json(detail({ status: "PAYABLE", paidOn: null, method: null, receiptUrl: null, paidBy: null, paidAt: null, undonePayments: [old({ receiptUrl: null, reason: "OTHER", reasonText: "Paguei duas vezes", paidAt: null })] })));
    expect(await payments()).toHaveLength(1);
    const panel = within(await drawer());
    expect(panel.getByText("A pagar")).toBeInTheDocument();
    expect(panel.queryByRole("link", { name: "Ver Comprovante" })).toBeNull();
    expect(panel.getByText("Registrado por Bia Admin")).toBeInTheDocument();
    expect(panel.getByText(/Motivo: Paguei duas vezes$/)).toBeInTheDocument();
  });

  it("sem pagamento; a cancelada traz quem cancelou e o motivo", async () => {
    setup(() => HttpResponse.json(detail({ status: "CANCELED", paidOn: null, method: null, receiptUrl: null, paidBy: null, paidAt: null, undonePayments: [], createdBy: null, cancelReason: "DUPLICATE", canceledBy: "Caio Lima", canceledAt: "2026-12-04T13:00:00Z" })));
    const panel = within(await drawer());
    expect(await panel.findByText("Nenhum pagamento registrado.")).toBeInTheDocument();
    expect(panel.getByText("Lançada por Sistema em 30/11/2026")).toBeInTheDocument();
    expect(panel.getByText("Cancelada por Caio Lima em 04/12/2026 10h00 · Motivo: Duplicada")).toBeInTheDocument();
  });

  it("carregando e erro com Tentar de Novo", async () => {
    const user = userEvent.setup();
    const held = gate();
    let fail = true;
    setup(async () => {
      await held.opened;
      return fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(detail());
    });
    const panel = within(await screen.findByRole("dialog", { name: "Histórico da Conta" }));
    expect(panel.getByText("Carregando…")).toBeInTheDocument();
    held.release();
    const retry = await panel.findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    expect(await payments()).toHaveLength(2);
  });

  it.each([
    [403, "FORBIDDEN", "Você Não Tem Acesso"],
    [404, "NOT_FOUND", "Conta Não Encontrada"],
  ])("%i mostra o estado próprio", async (status, code, title) => {
    setup(() => HttpResponse.json({ code }, { status }));
    expect(await within(await screen.findByRole("dialog", { name: "Histórico da Conta" })).findByText(title)).toBeInTheDocument();
  });

  it("fechar volta à lista com os filtros", async () => {
    const user = userEvent.setup();
    setup(undefined, "/contas-a-pagar/p4?view=PAID&category=WATER");
    await payments();
    await user.click(within(await drawer()).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(`${currentLocation().pathname}${currentLocation().search}`).toBe("/contas-a-pagar?view=PAID&category=WATER"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup();
    await payments();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
