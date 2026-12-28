import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes } from "react-router";
import { resetSignupEmailMock, SIGNUP_ID, signupEmailMock } from "@/mocks/signup";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { ConfirmEmailLinkPage } from "./ConfirmEmailLinkPage";
import { ConfirmEmailStep } from "./ConfirmEmailStep";

function open(code: string) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[`/cadastro/confirmar-email/${code}`]}>
        <Routes>
          <Route path="/cadastro/confirmar-email/:code" element={<ConfirmEmailLinkPage />} />
          <Route path="/cadastro/email/:signupId" element={<ConfirmEmailStep />} />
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

  it("#1199 CA1: link de cadastro já confirmado mostra E-mail Confirmado de novo", async () => {
    signupEmailMock.confirmed = true;
    open("vencido");
    expect(await screen.findByRole("heading", { name: "E-mail Confirmado" })).toBeInTheDocument();
  });

  it("#1199 CA3: link vencido reenvia de verdade e mostra a espera, com o e-mail mascarado e a contagem", async () => {
    const user = userEvent.setup();
    open("vencido");
    expect(await screen.findByText(/ele vai para o mesmo e-mail/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reenviar E-mail" }));
    expect(await screen.findByText(/m\*\*\*@exemplo\.test/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Reenviar E-mail em \d+ s/ })).toBeDisabled();
    expect(signupEmailMock.resends).toBe(1);
  });

  it("#1199 CA3: se o servidor pedir para esperar, abre a espera com o tempo que falta, sem novo envio", async () => {
    signupEmailMock.resends = 3;
    const user = userEvent.setup();
    open("vencido");
    await user.click(await screen.findByRole("button", { name: "Reenviar E-mail" }));
    expect(await screen.findByText("Tente de novo em 60 minutos ou fale com o suporte.")).toBeInTheDocument();
    expect(signupEmailMock.resends).toBe(3);
  });

  it.each([
    [500, "INTERNAL_ERROR"],
    [429, "TOO_MANY_REQUESTS"], // limite por IP: vem sem o tempo de espera
  ])("#1199 CA3: falha %i ao reenviar fica nesta tela, com o botão de volta", async (status, code) => {
    server.use(http.post("*/public/signup/:id/email/resend", () => HttpResponse.json({ code, message: "m", changed: false, fields: [], traceId: "t" }, { status })));
    const user = userEvent.setup();
    open("vencido");
    await user.click(await screen.findByRole("button", { name: "Reenviar E-mail" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Este Link Não Vale Mais" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reenviar E-mail" })).toBeEnabled();
  });

  it("#1199 CA4: código sem cadastro em aberto não oferece reenvio; recomeça o cadastro", async () => {
    const user = userEvent.setup();
    open("qualquer");
    expect(await screen.findByRole("heading", { name: "Este Link Não Vale Mais" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reenviar E-mail" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Recomeçar o Cadastro" }));
    expect(await screen.findByRole("heading", { name: "Tela do cadastro" })).toBeInTheDocument();
  });

  it("CA8: erro do servidor mostra Tentar de Novo", async () => {
    open("erro");
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it.each([
    ["claro", false, "qualquer"],
    ["escuro", true, "qualquer"],
    ["claro", false, "vencido"],
    ["escuro", true, "vencido"],
  ])("CA8: sem violações no axe a 360 px no tema %s (escuro: %s, link %s)", async (_n, dark, code) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = open(code);
    await screen.findByRole("heading", { name: "Este Link Não Vale Mais" });
    expect(await axeViolations(container)).toEqual([]);
  });
});
