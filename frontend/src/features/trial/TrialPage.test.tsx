import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { trialPage } from "@/mocks/trial";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

const Where = () => <output data-testid="where">{useLocation().pathname}</output>;
const open = (shortName: string) =>
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[`/aula/${shortName}`]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );

const POST = "/api/v1/public/trial/:shortName/requests";

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText(/^Seu nome/), "Visitante Sintético");
  await user.type(screen.getByLabelText(/^Celular/), "21900000155");
  await user.click(screen.getByRole("checkbox", { name: "Li e aceito a política de privacidade" }));
}
const send = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Pedir Aula Experimental" }));

describe("TrialPage (RF-AEX-01)", () => {
  beforeEach(() => server.use(http.get("/api/v1/auth/session", () => HttpResponse.json({}, { status: 401 }))));

  it("CA1, CA13: organização, unidade, endereço, três passos, aula gratuita e formulário sem menu, sem violações no axe nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      const { unmount } = open("unidade-centro");
      expect(await screen.findByRole("heading", { name: "Aula Experimental Grátis" })).toBeInTheDocument();
      expect(screen.getByText("Academia Alfa")).toBeInTheDocument();
      expect(screen.getByText("Unidade Centro · Rua Fictícia, 100, Centro, Rio de Janeiro")).toBeInTheDocument();
      expect(screen.getByText("A aula é gratuita, sem compromisso.")).toBeInTheDocument();
      expect(screen.getAllByRole("listitem")).toHaveLength(3);
      expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Ainda não sei", "Jiu-Jitsu", "Muay Thai"]);
      expect(screen.queryByRole("navigation")).toBeNull();
      expect(document.title).toBe("Aula Experimental · Academia Alfa · Unidade Centro");
      expect(await axeViolations(document.body)).toEqual([]);
      unmount();
    }
  });

  it("CA2: o nome curto antigo abre a página e o endereço passa ao atual; o inexistente mostra página não encontrada", async () => {
    const first = open("centro-antigo");
    // O endereço muda antes: a troca carrega a página de novo, e o título achado antes dela sai da tela.
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/aula/unidade-centro"));
    expect(await screen.findByRole("heading", { name: "Aula Experimental Grátis" })).toBeInTheDocument();
    first.unmount();
    open("nunca-existiu");
    expect(await screen.findByText("Página Não Encontrada")).toBeInTheDocument();
  });

  it("#1200 CA17: no endereço antigo o formulário aparece uma vez e guarda o que foi digitado enquanto a página lê de novo", async () => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    server.use(
      http.get("/api/v1/public/trial/:shortName", async ({ params }) => {
        if (params.shortName === "unidade-centro") await held;
        return HttpResponse.json(trialPage("unidade-centro").body);
      }),
    );
    const user = userEvent.setup();
    open("centro-antigo");
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/aula/unidade-centro"));
    const name = screen.getByLabelText(/^Seu nome/);
    await user.type(name, "Visitante Sintético");
    release();
    await act(() => delay(50));
    expect(screen.getByLabelText(/^Seu nome/)).toBe(name);
    expect(name).toHaveValue("Visitante Sintético");
  });

  it("CA3, CA4: erros no campo sem enviar; a política de privacidade abre o texto vigente", async () => {
    const user = userEvent.setup();
    open("unidade-centro");
    await user.click(await screen.findByRole("radio", { name: "Para meu filho ou filha" }));
    await send(user);
    for (const text of ["Informe um celular com DDD.", "De 1 a 17 anos.", "Aceite a política de privacidade para enviar."]) expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getAllByText("Campo obrigatório.")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Política de privacidade" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Política de privacidade" })).not.toBeEmptyDOMElement();
  });

  it("CA7: o pedido aceito mostra o telefone e a criança; Enviar outro pedido volta ao formulário vazio", async () => {
    let body: unknown;
    server.use(http.post(POST, async ({ request }) => ((body = await request.json()), new HttpResponse(null, { status: 201 }))));
    const user = userEvent.setup();
    open("unidade-centro");
    await user.click(await screen.findByRole("radio", { name: "Para meu filho ou filha" }));
    await fill(user);
    await user.type(screen.getByLabelText(/^Nome da criança/), "Criança Sintética");
    await user.type(screen.getByLabelText(/^Idade/), "9");
    await user.click(screen.getByRole("checkbox", { name: "Noite" }));
    await send(user);
    expect(await screen.findByRole("heading", { name: "Pedido Enviado" })).toBeInTheDocument();
    expect(screen.getByText("A unidade vai entrar em contato pelo celular (21) 90000-0155 sobre a aula de Criança Sintética.")).toBeInTheDocument();
    expect(body).toEqual({ contactName: "Visitante Sintético", phone: "21900000155", forChild: true, childName: "Criança Sintética", childAge: 9, periods: ["EVENING"], acceptPrivacy: true });
    expect(await axeViolations(document.body)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Enviar outro pedido" }));
    expect(screen.getByLabelText(/^Seu nome/)).toHaveValue("");
  });

  it("CA8: erro de rede ou 5xx mantém o preenchido e mostra o telefone da unidade em texto, sem link do WhatsApp (RNF-42)", async () => {
    const user = userEvent.setup();
    server.use(http.post(POST, () => HttpResponse.error()));
    open("unidade-centro");
    await fill(user);
    await send(user);
    for (const status of [0, 500]) {
      if (status) {
        server.use(http.post(POST, () => new HttpResponse(null, { status })));
        await send(user);
      }
      expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível enviar. O que você preencheu está mantido; tente de novo ou fale com a unidade: (21) 90000-0000.");
      expect(screen.getByLabelText(/^Seu nome/)).toHaveValue("Visitante Sintético");
      expect(screen.getByLabelText(/^Celular/)).toHaveValue("(21) 90000-0155");
      expect(document.querySelector('a[href*="wa.me"]')).toBeNull();
    }
  });

  it("CA8: sem telefone na unidade, a falha avisa sem contato e mantém o preenchido", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/public/trial/:shortName", () => HttpResponse.json({ ...trialPage("unidade-centro").body, phone: null })),
      http.post(POST, () => HttpResponse.error()),
    );
    open("unidade-centro");
    await fill(user);
    await send(user);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível enviar. O que você preencheu está mantido; tente de novo.");
    expect(alert).not.toHaveTextContent("fale com a unidade");
    expect(screen.getByLabelText(/^Seu nome/)).toHaveValue("Visitante Sintético");
  });

  it("CA5: limite e desafio têm aviso próprio; o erro do servidor vai ao campo", async () => {
    const user = userEvent.setup();
    const fail = (status: number, code: string, fields: { field: string; message: string }[] = []) =>
      server.use(http.post(POST, () => HttpResponse.json({ code, message: "x", changed: false, fields, traceId: "t" }, { status })));
    open("unidade-centro");
    await fill(user);
    fail(429, "TOO_MANY_REQUESTS");
    await send(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("Muitos envios seguidos.");
    fail(400, "CHALLENGE_FAILED");
    await send(user);
    expect(await screen.findByText(/Não foi possível confirmar que é você/)).toBeInTheDocument();
    fail(400, "VALIDATION_ERROR", [{ field: "modalityId", message: "x" }]);
    await send(user);
    expect(await screen.findByText("Esta modalidade não é oferecida pela unidade.")).toBeInTheDocument();
  });

  it("CA8, CA10: unidade que não recebe mostra o aviso com o contato; sem telefone, o aviso vem sem ele", async () => {
    const first = open("unidade-fechada");
    expect(await screen.findByText("Esta unidade não está recebendo pedidos por aqui")).toBeInTheDocument();
    expect(screen.getByText("Fale com a unidade: (21) 90000-0000.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pedir Aula Experimental" })).toBeNull();
    expect(await axeViolations(document.body)).toEqual([]);
    expect(document.querySelector('a[href*="wa.me"]')).toBeNull();
    first.unmount();
    server.use(http.get("/api/v1/public/trial/:shortName", () => HttpResponse.json({ ...trialPage("unidade-fechada").body, phone: null })));
    open("unidade-fechada");
    // A consulta guardada mostra a leitura anterior até a nova chegar.
    expect(await screen.findByText("Procure a unidade para saber como fazer uma aula.")).toBeInTheDocument();
    expect(screen.queryByText(/90000-0000/)).toBeNull();
  });

  it("CA13: carregando e erro com nova tentativa", async () => {
    let calls = 0;
    server.use(
      http.get("/api/v1/public/trial/:shortName", async () => (await delay(20), ++calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(trialPage("unidade-centro").body))),
    );
    open("unidade-centro");
    expect(screen.getByText("Carregando…")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Tentar de novo|Tentar novamente/i }));
    expect(await screen.findByRole("heading", { name: "Aula Experimental Grátis" })).toBeInTheDocument();
  });
});
