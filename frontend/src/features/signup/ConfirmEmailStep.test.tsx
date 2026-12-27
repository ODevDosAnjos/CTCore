import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { resetSignupEmailMock, SIGNUP_ID, signupEmailMock } from "@/mocks/signup";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { ConfirmEmailStep } from "./ConfirmEmailStep";

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function open(id: string = SIGNUP_ID) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[`/cadastro/email/${id}`]}>
        <Routes>
          <Route path="/cadastro/email/:signupId" element={<ConfirmEmailStep />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("ConfirmEmailStep (RF-CAD-02)", () => {
  beforeEach(() => resetSignupEmailMock());
  afterEach(() => vi.useRealTimers());

  it("CA3: mostra o e-mail mascarado, o reenvio e o botão Já confirmei", async () => {
    open();
    expect(await screen.findByText(/m\*\*\*@exemplo\.test/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reenviar E-mail" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Já confirmei" })).toBeEnabled();
    expect(screen.getByText("Etapa 2 de 3: E-mail")).toBeInTheDocument();
  });

  it("CA3: avança sozinha quando o servidor passa a dizer confirmado (consulta a cada 5 s)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signupEmailMock.confirmAfterPolls = 3;
    open();
    expect(await screen.findByRole("heading", { name: "Confirme Seu E-mail" })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(11000));
    expect(await screen.findByTestId("where")).toHaveTextContent("/cadastro/aceite/");
  });

  it("RF-CAD-03: confirmado o e-mail, segue sozinho para o aceite e pagamento", async () => {
    signupEmailMock.confirmed = true;
    open();
    expect(await screen.findByTestId("where")).toHaveTextContent(`/cadastro/aceite/${SIGNUP_ID}`);
  });

  it("CA3: Já confirmei consulta na hora", async () => {
    const user = userEvent.setup();
    open();
    await screen.findByText(/m\*\*\*@/);
    signupEmailMock.confirmed = true;
    await user.click(screen.getByRole("button", { name: "Já confirmei" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/cadastro/aceite/");
  });

  it("CA4: o reenvio avisa que o link anterior caiu e passa a contar", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    const resend = await screen.findByRole("button", { name: "Reenviar E-mail" });
    expect(resend).toBeEnabled();
    await act(async () => resend.click());
    expect(await screen.findByText("Enviamos um novo link. O anterior deixou de valer.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Reenviar E-mail em \d+ s/ })).toBeDisabled();
  });

  it("CA4: depois do limite o servidor responde 429 e a tela diz em quantos minutos tentar", async () => {
    server.use(
      http.post("*/public/signup/:id/email/resend", () =>
        HttpResponse.json({ code: "TOO_MANY_REQUESTS", message: "m", changed: false, fields: [{ field: "retryAfterSeconds", message: "3540" }], traceId: "t" }, { status: 429 }),
      ),
    );
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: "Reenviar E-mail" }));
    expect(await screen.findByText("Tente de novo em 59 minutos ou fale com o suporte.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reenviar E-mail" })).toBeDisabled();
  });

  it("#1199 CA5: cadastro desconhecido ou vencido não mostra e-mail nem reenvio e segue para a tela que diz isso", async () => {
    const id = "00000000-0000-0000-0000-00000000dead";
    open(id);
    expect(await screen.findByTestId("where")).toHaveTextContent(`/cadastro/aceite/${id}`);
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("CA8: erro ao consultar mostra Tentar de Novo", async () => {
    server.use(http.get("*/public/signup/:id/email-status", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    const user = userEvent.setup();
    open();
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    server.resetHandlers();
    await user.click(retry);
    expect(await screen.findByText(/m\*\*\*@/)).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA8: sem violações no axe a 360 px no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = open();
    await screen.findByText(/m\*\*\*@/);
    expect(await axeViolations(container)).toEqual([]);
  });
});
