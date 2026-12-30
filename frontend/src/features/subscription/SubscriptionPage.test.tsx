import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { currentLocation } from "@/test/location";
import { setup, view } from "./testSetup";

const ready = () => screen.findByRole("heading", { name: "Assinatura", level: 1 });

describe("SubscriptionPage", () => {
  it("CA1: o Coordenador abre o Resumo na moldura, com o item no menu; ?aba=faturas abre Faturas; aba inválida cai em Resumo", async () => {
    setup();
    await ready();
    expect(await screen.findByText("Ativa")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Assinatura" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("tab", { name: "Resumo" })).toHaveAttribute("aria-selected", "true");
  });

  it("CA1: ?aba=faturas abre Faturas e aba inválida cai em Resumo", async () => {
    setup("COORDINATOR", "/configuracoes/assinatura?aba=faturas");
    await ready();
    expect(await screen.findByText("Faturas", { selector: "h2" })).toBeInTheDocument();
  });

  it("CA1: aba inválida cai em Resumo", async () => {
    setup("COORDINATOR", "/configuracoes/assinatura?aba=xxx");
    await ready();
    expect(screen.getByRole("tab", { name: "Resumo" })).toHaveAttribute("aria-selected", "true");
  });

  it.each(["ADMINISTRATOR", "TEACHER"])("CA2: %s vê sem permissão e o menu não traz Assinatura", async (role) => {
    // O Administrador recebe a visão reduzida (só situação e aviso): a tela mostra "sem permissão".
    setup(role, "/configuracoes/assinatura", { view: { ...view, billing: null, card: null } as never });
    if (role === "TEACHER") return void (await waitFor(() => expect(currentLocation()).not.toContain("/configuracoes/assinatura")));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Assinatura" })).toBeNull();
  });

  it("CA3, CA4, CA5: desconto e previsão com assinatura, desconto e total, sem vaga (RN-ASS-20)", async () => {
    setup();
    await ready();
    const forecast = (await screen.findByRole("heading", { name: "Próxima Fatura" })).closest("section")!;
    expect(screen.getByText("20% por mais 2 ciclos")).toBeInTheDocument();
    expect(within(forecast).getAllByRole("term").map((x) => x.textContent)).toEqual(["Assinatura", "Desconto", "Total previsto"]);
    expect(forecast).toHaveTextContent(/R\$\s150,00/);
    expect(forecast).toHaveTextContent(/R\$\s120,00/);
    expect(screen.queryByText(/vaga|pico/i)).toBeNull();
  });

  it("CA5: desconto sem prazo e sem desconto", async () => {
    setup("COORDINATOR", "/configuracoes/assinatura", { view: { ...view, discount: { kind: "PERCENT", value: 10, cyclesLeft: null } } });
    expect(await screen.findByText("10% sem prazo")).toBeInTheDocument();
  });

  it("CA5: sem desconto mostra Nenhum", async () => {
    setup("COORDINATOR", "/configuracoes/assinatura", { view: { ...view, discount: null } });
    expect(await screen.findByText("Nenhum")).toBeInTheDocument();
  });

  it("CA16: o erro de rede mostra Tentar de novo e a tentativa seguinte carrega", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", "/configuracoes/assinatura", { view: new Response(null, { status: 500 }) });
    await ready();
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    server.use(http.get("/api/v1/subscription", () => HttpResponse.json(view)));
    await user.click(retry);
    expect(await screen.findByText("Ativa")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA16: a 360 px não tem violações no axe no tema %s, em cada aba", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = setup();
    await ready();
    await screen.findByText("Ativa");
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("tab", { name: "Faturas" }));
    await screen.findByRole("button", { name: /Pagar a fatura/ });
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("tab", { name: "Pagamento" }));
    await screen.findByLabelText(/^Titular/);
    expect(await axeViolations(container)).toEqual([]);
  });
});
