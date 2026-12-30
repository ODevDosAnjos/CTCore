import { render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { PaymentBanners } from "./PaymentBanners";
import { notifyPaymentConnection } from "./paymentConnectionEvents";

const unit = (paymentAccount: string | null) => ({ id: "u1", name: "Tijuca", coverUrl: null, paymentAccount });
const current = (body: unknown) => server.use(http.get("/api/v1/units/current", () => HttpResponse.json(body as object)));
const show = (coordinator = true) =>
  render(
    <MemoryRouter>
      <PaymentBanners coordinator={coordinator} />
    </MemoryRouter>,
  );

describe("PaymentBanners (RF-PAG-01)", () => {
  it.each([
    ["TOKEN_EXPIRED", "Mercado Pago com acesso expirado."],
    ["DISCONNECTED", "Mercado Pago desconectado."],
  ])("conta %s: faixa com Reconectar na aba da organização", async (state, title) => {
    current(unit(state));
    const { container } = show();
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Reconectar" })).toHaveAttribute("href", "/configuracoes/organizacao?aba=recebimento");
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each(["CONNECTED", "NOT_CONNECTED", "NOT_USED", null])("conta %s: não mostra nada", async (state) => {
    let asked = false;
    server.use(http.get("/api/v1/units/current", () => ((asked = true), HttpResponse.json(unit(state)))));
    const { container } = show();
    await waitFor(() => expect(asked).toBe(true));
    expect(container).toBeEmptyDOMElement();
  });

  it("CA13: o Administrador lê Fale com o Coordenador, sem link", async () => {
    current(unit("DISCONNECTED"));
    show(false);
    expect(await screen.findByText("Fale com o Coordenador")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("some ao reconectar, sem recarregar a página", async () => {
    current(unit("DISCONNECTED"));
    show();
    expect(await screen.findByRole("link", { name: "Reconectar" })).toBeInTheDocument();
    current(unit("CONNECTED"));
    notifyPaymentConnection();
    await waitFor(() => expect(screen.queryByRole("link", { name: "Reconectar" })).not.toBeInTheDocument());
  });

  it("sem permissão ou com erro, não mostra nada", async () => {
    server.use(http.get("/api/v1/units/current", () => new HttpResponse(null, { status: 403 })));
    const { container } = show();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
