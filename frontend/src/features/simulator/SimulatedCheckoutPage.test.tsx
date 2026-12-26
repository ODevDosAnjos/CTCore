import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { resetSimulator } from "@/mocks/simulator";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

const open = (id: string) =>
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[`/simulador/pagamento/${id}`]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );

beforeEach(resetSimulator);

describe("SimulatedCheckoutPage (issue 1005, CA18)", () => {
  it("sem pagamento, abandonar volta com resultado=abandono, sem violações no axe nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      const { unmount } = open("demo");
      expect(await screen.findByRole("link", { name: "Abandonar" })).toHaveAttribute("href", expect.stringContaining("resultado=abandono"));
      expect(await axeViolations(document.body)).toEqual([]);
      unmount();
    }
  });

  it("recusa, boleto, confirmação, estorno parcial e contestação mudam o pagamento", async () => {
    const user = userEvent.setup();
    open("demo");
    await user.click(await screen.findByRole("button", { name: "Recusar" }));
    expect(await screen.findByText(/Pix · Recusado/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Gerar boleto" }));
    await user.click(await screen.findByRole("button", { name: "Confirmar Boleto" }));
    expect(await screen.findByText(/Boleto · Aprovado/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Valor do estorno parcial"), "1000");
    await user.click(screen.getByRole("button", { name: "Estornar parte" }));
    expect(await screen.findByText(/Devolvido: R\$\s10,00/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Contestar" }));
    await user.click(await screen.findByRole("button", { name: "Decidir para quem pagou" }));
    expect(await screen.findByText(/Boleto · Contestação perdida/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voltar ao Sistema" })).toBeInTheDocument();
  });

  it("link desconhecido ou fora do modo simulado mostra que não existe", async () => {
    open("outro");
    expect(await screen.findByText("Link de Pagamento Não Encontrado")).toBeInTheDocument();
  });
});
