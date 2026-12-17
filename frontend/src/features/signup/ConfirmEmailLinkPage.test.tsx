import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { resetSignupEmailMock, SIGNUP_ID } from "@/mocks/signup";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { ConfirmEmailLinkPage } from "./ConfirmEmailLinkPage";

function open(code: string) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[`/cadastro/confirmar-email/${code}`]}>
        <Routes>
          <Route path="/cadastro/confirmar-email/:code" element={<ConfirmEmailLinkPage />} />
          <Route path="/cadastro" element={<h1>Tela do cadastro</h1>} />
          <Route path="/cadastro/aceite/:signupId" element={<h1>Tela do aceite</h1>} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("ConfirmEmailLinkPage (RF-CAD-02)", () => {
  beforeEach(() => resetSignupEmailMock());

  it("CA2: link válido mostra E-mail Confirmado", async () => {
    open("valido");
    expect(await screen.findByRole("heading", { name: "E-mail Confirmado" })).toBeInTheDocument();
  });

  it("RF-CAD-03: Continuar o Cadastro leva ao aceite e pagamento", async () => {
    const user = userEvent.setup();
    open("valido");
    await user.click(await screen.findByRole("button", { name: "Continuar o Cadastro" }));
    expect(await screen.findByRole("heading", { name: "Tela do aceite" })).toBeInTheDocument();
    expect(SIGNUP_ID).toBeTruthy();
  });

  it("CA8: link inválido mostra o erro com Reenviar E-mail, que leva ao cadastro", async () => {
    const user = userEvent.setup();
    open("qualquer");
    expect(await screen.findByRole("heading", { name: "Este Link Não Vale Mais" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reenviar E-mail" }));
    expect(await screen.findByRole("heading", { name: "Tela do cadastro" })).toBeInTheDocument();
  });

  it("CA8: erro do servidor mostra Tentar de Novo", async () => {
    open("erro");
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA8: sem violações no axe a 360 px no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = open("qualquer");
    await screen.findByRole("heading", { name: "Este Link Não Vale Mais" });
    expect(await axeViolations(container)).toEqual([]);
  });
});
