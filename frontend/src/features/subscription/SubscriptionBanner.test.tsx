import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { currentLocation } from "@/test/location";
import { setup, view } from "./testSetup";
import type { SubscriptionStatus, SubscriptionView } from "./useSubscription";

const admin = (status: SubscriptionStatus): SubscriptionView => ({
  status, notice: status, cycleStart: null, cycleEnd: null, seatsNow: null, seatsPeak: null, discount: null, nextInvoice: null, courtesyUntil: null, exportUntil: null, seatList: null, exportDays: null, billing: null, card: null,
});
const as = (status: SubscriptionStatus): SubscriptionView => ({ ...view, status, notice: status });
const banner = () => screen.findByRole("region", { name: "Aviso da assinatura" });
const none = () => screen.queryByRole("region", { name: "Aviso da assinatura" });
const home = "/";

describe("SubscriptionBanner (RF-ASS-04)", () => {
  it.each([
    ["OVERDUE", "Assinatura em Atraso", "warn"],
    ["READ_ONLY", "Assinatura em Somente Leitura", "danger"],
    ["SUSPENDED", "Assinatura Suspensa", "danger"],
  ] as const)("CA1-CA3: Coordenador em %s vê a faixa, sem fechar, com Pagar fatura nas faturas", async (status, title, tone) => {
    setup("COORDINATOR", home, { view: as(status) });
    const region = await banner();
    expect(region).toHaveTextContent(title);
    expect(region.querySelector("[data-tone]")).toHaveAttribute("data-tone", tone);
    expect(region.querySelector("button")).toBeNull();
    await userEvent.setup().click(screen.getByRole("link", { name: "Pagar fatura" }));
    await waitFor(() => expect(currentLocation().pathname + currentLocation().search).toBe("/configuracoes/assinatura?aba=faturas"));
    expect(await screen.findByRole("heading", { name: "Assinatura", level: 1 })).toBeInTheDocument();
  });

  it("CA4: o Administrador vê só o aviso, sem botão nem valor", async () => {
    setup("ADMINISTRATOR", home, { view: admin("OVERDUE") });
    const region = await banner();
    expect(region).toHaveTextContent("Avise o Coordenador da organização.");
    expect(screen.queryByRole("link", { name: "Pagar fatura" })).not.toBeInTheDocument();
    expect(region).not.toHaveTextContent(/R\$|\d{2}\/\d{2}/);
  });

  it.each(["ACTIVE", "COURTESY", "AWAITING_PAYMENT", "CANCEL_SCHEDULED", "CANCELED", "CLOSED"] as const)("CA5: %s não tem faixa", async (status) => {
    setup("COORDINATOR", home, { view: as(status) });
    await new Promise((r) => setTimeout(r, 50));
    expect(none()).not.toBeInTheDocument();
  });

  it.each([500, 403])("CA7: erro %s na consulta não mostra faixa nem erro", async (code) => {
    let hits = 0;
    setup("COORDINATOR", home);
    server.use(http.get("/api/v1/subscription", () => { hits += 1; return new Response(null, { status: code }); }));
    await waitFor(() => expect(hits).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 50));
    expect(none()).not.toBeInTheDocument();
    // o erro da própria tela do Início (outras consultas sem mock) não conta: só a faixa de assinatura não pode gerar erro
    expect(screen.queryAllByRole("alert").filter((a) => /assinatura/i.test(a.textContent ?? ""))).toEqual([]);
  });

  it("CA9: a faixa continua ao trocar de tela pelo menu", async () => {
    setup("COORDINATOR", home, { view: as("OVERDUE") });
    await banner();
    await userEvent.setup().click((await screen.findAllByRole("link", { name: /^Alunos/ }))[0]!);
    await waitFor(() => expect(currentLocation().pathname).toBe("/alunos"));
    expect(await banner()).toBeInTheDocument();
  });

  it("CA6: pagar a fatura tira a faixa sem recarregar", async () => {
    let status: SubscriptionStatus = "OVERDUE";
    const user = userEvent.setup();
    setup("COORDINATOR", "/configuracoes/assinatura?aba=faturas");
    server.use(
      http.get("/api/v1/subscription", () => HttpResponse.json(as(status))),
      http.post("/api/v1/subscription/invoices/:id/payments", () => {
        status = "ACTIVE";
        return HttpResponse.json({ status: "PAID", pixCode: null });
      }),
    );
    await user.click(await screen.findByRole("button", { name: /Pagar a fatura/ }));
    await user.type(screen.getByLabelText(/Número do cartão/), "4242424242424242");
    await user.type(screen.getByLabelText(/Nome impresso/), "Fulano de Tal");
    await user.type(screen.getByLabelText(/Validade/), "12/99");
    await user.type(screen.getByLabelText(/Código de segurança/), "123");
    await user.click(screen.getByRole("button", { name: /Pagar R\$/ }));
    await waitFor(() => expect(none()).not.toBeInTheDocument());
  });

  it.each([false, true])("CA8: sem violações no axe (escuro: %s), para Coordenador e Administrador", async (dark) => {
    setDevicePrefersDark(dark);
    for (const [role, v] of [["COORDINATOR", as("SUSPENDED")], ["ADMINISTRATOR", admin("READ_ONLY")]] as const) {
      const { unmount } = setup(role, home, { view: v });
      const region = await banner();
      expect(await axeViolations(region)).toEqual([]);
      unmount();
    }
  });
});
