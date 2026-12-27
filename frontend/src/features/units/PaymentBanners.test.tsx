import { render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { PaymentBanners } from "./PaymentBanners";
import { notifyPaymentConnection } from "./paymentConnectionEvents";

const unit = (id: string, name: string, paymentAccount: string, active = true) => ({ id, name, shortName: name, city: null, active, paymentAccount });
const mine = (list: unknown[]) => server.use(http.get("/api/v1/units/mine", () => HttpResponse.json(list)));
const show = (coordinator = true) =>
  render(
    <MemoryRouter>
      <PaymentBanners coordinator={coordinator} />
    </MemoryRouter>,
  );

describe("PaymentBanners (RF-PAG-01)", () => {
  it("uma faixa por unidade desconectada ou com acesso expirado, com Reconectar na aba da organização", async () => {
    mine([unit("u1", "Tijuca", "TOKEN_EXPIRED"), unit("u2", "Barra", "CONNECTED"), unit("u3", "Centro", "DISCONNECTED"), unit("u4", "Lapa", "NOT_CONNECTED"), unit("u5", "Velha", "DISCONNECTED", false)]);
    const { container } = show();
    expect(await screen.findByText("Mercado Pago com acesso expirado.")).toBeInTheDocument();
    expect(screen.getByText("Mercado Pago desconectado.")).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: "Reconectar" });
    expect(links.map((l) => l.getAttribute("href"))).toEqual(Array(2).fill("/configuracoes/organizacao?aba=recebimento"));
    expect(await axeViolations(container)).toEqual([]);
  });

  it("CA13: o Administrador lê Fale com o Coordenador, sem link", async () => {
    mine([unit("u1", "Tijuca", "DISCONNECTED")]);
    show(false);
    expect(await screen.findByText("Fale com o Coordenador")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("some ao reconectar, sem recarregar a página", async () => {
    mine([unit("u1", "Tijuca", "DISCONNECTED")]);
    show();
    expect(await screen.findByRole("link", { name: "Reconectar" })).toBeInTheDocument();
    mine([unit("u1", "Tijuca", "CONNECTED")]);
    notifyPaymentConnection();
    await waitFor(() => expect(screen.queryByRole("link", { name: "Reconectar" })).not.toBeInTheDocument());
  });

  it("sem permissão ou com erro, não mostra nada", async () => {
    server.use(http.get("/api/v1/units/mine", () => new HttpResponse(null, { status: 403 })));
    const { container } = show();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
