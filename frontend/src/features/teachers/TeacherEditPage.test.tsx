import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { detail, sent, setup, state, stubImageApis } from "@/test/teacherKit";

stubImageApis();

const EDIT = "/professores/t1/editar";
const trilha = () => screen.getByRole("navigation", { name: /^Você Está em$/i });
const open = async () => {
  const user = userEvent.setup();
  setup({ path: EDIT });
  const name = await screen.findByLabelText("Nome Completo *");
  return { user, name };
};

describe("TeacherEditPage (RF-PRO-03, RNF-59, issue 660)", () => {
  it("CA7: abre como tela dentro da moldura, com trilha até o painel, as quatro seções e Salvar e Cancelar embaixo; preenchida com os dados gravados", async () => {
    const { name } = await open();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: /^Editar Professor$/i, level: 1 })).toBeInTheDocument();
    await waitFor(() => expect(within(trilha()).getByRole("link", { name: /^Ana Souza$/i })).toHaveAttribute("href", "/professores/t1"));
    expect(within(trilha()).getByRole("link", { name: /^Professores$/i })).toHaveAttribute("href", "/professores");
    expect(within(trilha()).getByText("Editar Professor")).toHaveAttribute("aria-current", "page");
    for (const title of ["Dados", "Modalidades e Graduação", "Unidades", "Acesso"]) expect(screen.getByRole("region", { name: title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Salvar$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Cancelar$/i })).toBeInTheDocument();
    expect(name).toHaveValue("Ana Souza");
    expect(screen.getByLabelText("Celular *")).toHaveValue("(11) 91234-5678");
    expect(screen.getByRole("checkbox", { name: /^Centro$/i })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /^Norte$/i })).not.toBeChecked();
    expect(screen.getByLabelText("Nível em Jiu-Jitsu")).toHaveValue("l2");
    expect(within(screen.getByRole("group", { name: /^Grau em Jiu-Jitsu$/i })).getByText("3º grau")).toBeInTheDocument();
    expect(screen.getByText("AS")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Salvar$/i }).parentElement!.className).toContain("sticky");
    expect(screen.queryByText("Apresentação")).toBeNull();
  });

  it("CA8: salvar envia o PUT, mostra o aviso e volta ao painel com a consulta da lista e o nome novo", async () => {
    const user = userEvent.setup();
    setup({ path: `${EDIT}?pagina=2&status=ACTIVE` });
    const name = await screen.findByLabelText("Nome Completo *");
    await user.clear(name);
    await user.type(name, "Ana Maria");
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    expect(await screen.findByRole("heading", { name: /^Ana Maria$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/professores/t1?pagina=2&status=ACTIVE");
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Dados salvos.");
    expect(sent[0]).toMatchObject({ method: "PUT", body: { name: "Ana Maria", unitIds: ["u1"], modalities: [{ modalityId: "m1", levelId: "l2", degree: 3 }] } });
  });

  it.each(["Faixa preta.", null])("#1200 CA15: salvar devolve a apresentação gravada (%j), que a tela não mostra", async (bio) => {
    const user = userEvent.setup();
    setup({ path: EDIT });
    state.current = detail({ bio });
    const name = await screen.findByLabelText("Nome Completo *");
    await user.clear(name);
    await user.type(name, "Ana Maria");
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ method: "PUT", body: { name: "Ana Maria", bio } });
  });

  it("CA8: Cancelar volta ao painel sem chamar o PUT", async () => {
    const user = userEvent.setup();
    setup({ path: `${EDIT}?pagina=2` });
    await screen.findByLabelText("Nome Completo *");
    await user.click(screen.getByRole("button", { name: /^Cancelar$/i }));
    expect(await screen.findByRole("heading", { name: /^Ana Souza$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/professores/t1?pagina=2");
    expect(sent).toEqual([]);
  });

  it("CA8, CA4: erro 400 aparece no campo e a tela continua aberta", async () => {
    const { user } = await open();
    server.use(http.put("/api/v1/teachers/t1", () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "cpf", message: "CPF inválido" }] }, { status: 400 })));
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    expect(await screen.findByText("CPF inválido")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Editar Professor$/i, level: 1 })).toBeInTheDocument();
  });

  it("CA8: modalidade retirada com turma ativa (409) mostra a mensagem e as turmas; a tela continua aberta", async () => {
    const { user } = await open();
    server.use(
      http.put("/api/v1/teachers/t1", () =>
        HttpResponse.json(
          { code: "TEACHER_MODALITY_IN_USE", message: "x", changed: false, fields: [{ field: "class", message: "Jiu-Jitsu Adulto" }, { field: "class", message: "Jiu-Jitsu Kids" }] },
          { status: 409 },
        ),
      ),
    );
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    expect(await screen.findByText(/Ele é titular ou auxiliar destas turmas/i)).toBeInTheDocument();
    expect(screen.getByText(/^Jiu-Jitsu Adulto$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Jiu-Jitsu Kids$/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Editar Professor$/i, level: 1 })).toBeInTheDocument();
  });

  it("RN-PRO-09: desmarcar a modalidade com turma ativa mostra o aviso na hora e trava o Salvar; remarcar libera", async () => {
    const user = userEvent.setup();
    setup({ path: EDIT });
    state.current = detail({
      classes: [
        { id: "c1", name: "Jiu-Jitsu Adulto · Manhã", role: "HEAD", modalityId: "m1", unitName: "Centro", schedule: [] },
        { id: "c2", name: "Jiu-Jitsu Kids", role: "HEAD", modalityId: "m1", unitName: "Centro", schedule: [] },
        { id: "c3", name: "Jiu-Jitsu Adulto · Noite", role: "ASSISTANT", modalityId: "m1", unitName: "Norte", schedule: [] },
      ],
    });
    await screen.findByLabelText("Nome Completo *");
    await user.click(screen.getByRole("checkbox", { name: /^Jiu-Jitsu$/i }));
    expect(screen.getByText("O Jiu-Jitsu não pode sair do Ana")).toBeInTheDocument();
    expect(screen.getByText("Titular: Jiu-Jitsu Adulto · Manhã e Jiu-Jitsu Kids (Centro)")).toBeInTheDocument();
    expect(screen.getByText("Auxiliar: Jiu-Jitsu Adulto · Noite (Norte)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Salvar$/i })).toBeDisabled();
    expect(sent).toEqual([]);
    await user.click(screen.getByRole("checkbox", { name: /^Jiu-Jitsu$/i }));
    expect(screen.queryByText("O Jiu-Jitsu não pode sair do Ana")).toBeNull();
    expect(screen.getByRole("button", { name: /^Salvar$/i })).toBeEnabled();
  });

  it("CA10: sem acesso, a chave Enviar convite ao salvar vem desligada; ligada, salvar dá o acesso nas unidades marcadas", async () => {
    const { user } = await open();
    expect(screen.getByText("Sem Acesso")).toBeInTheDocument();
    const toggle = screen.getByRole("switch", { name: /^Enviar convite ao salvar$/i });
    expect(toggle).not.toBeChecked();
    server.use(
      http.post("/api/v1/teachers/t1/access", async ({ request }) => {
        sent.push({ method: "POST", url: "/teachers/t1/access", body: await request.json() });
        return HttpResponse.json(detail({ access: "PENDING" }));
      }),
    );
    await user.click(toggle);
    await user.click(screen.getByRole("button", { name: /^Salvar e Enviar Convite$/i }));
    expect(await screen.findByRole("heading", { name: /^Ana Souza$/i, level: 1 })).toBeInTheDocument();
    expect(sent.map((c) => c.url)).toEqual(["/teachers/t1", "/teachers/t1/access"]);
    expect(sent[1].body).toEqual({ unitIds: ["u1"] });
  });

  it("CA10: convite que falha deixa o cadastro salvo e Tentar de novo repete só o convite", async () => {
    const { user } = await open();
    let calls = 0;
    server.use(
      http.post("/api/v1/teachers/t1/access", () => {
        calls += 1;
        return calls === 1 ? HttpResponse.json({ code: "STAFF_LIMIT_REACHED" }, { status: 409 }) : HttpResponse.json(detail({ access: "PENDING" }));
      }),
    );
    await user.click(screen.getByRole("switch", { name: /^Enviar convite ao salvar$/i }));
    await user.click(screen.getByRole("button", { name: /^Salvar e Enviar Convite$/i }));
    expect(await screen.findByText("O cadastro foi salvo, mas o convite não foi enviado.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await screen.findByRole("heading", { name: /^Ana Souza$/i, level: 1 })).toBeInTheDocument();
    expect(sent.filter((c) => c.method === "PUT")).toHaveLength(1);
    expect(calls).toBe(2);
  });

  it.each([
    ["PENDING", "Convite Enviado"],
    ["ACTIVE", "Acesso Ativo"],
  ] as const)("CA10: com acesso %s a seção só mostra a situação, sem a chave", async (access, text) => {
    const user = userEvent.setup();
    setup({ path: EDIT });
    state.current = detail({ access });
    await screen.findByLabelText("Nome Completo *");
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /^Enviar convite ao salvar$/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    await screen.findByRole("heading", { name: /^Ana Souza$/i, level: 1 });
    expect(sent.map((c) => c.url)).toEqual(["/teachers/t1"]);
  });

  it("CA11: id inexistente mostra não encontrado", async () => {
    setup({ path: "/professores/zz/editar" });
    server.use(http.get("/api/v1/teachers/zz", () => HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 })));
    expect(await screen.findByText("Professor Não Encontrado")).toBeInTheDocument();
  });

  it("CA11: 403 mostra sem permissão", async () => {
    setup({ path: EDIT });
    server.use(http.get("/api/v1/teachers/t1", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nome Completo *")).toBeNull();
  });

  it("CA11: erro de rede mostra o erro e Tentar de novo carrega o formulário", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup({ path: EDIT });
    server.use(http.get("/api/v1/teachers/t1", () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(state.current))));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    expect(await screen.findByLabelText("Nome Completo *")).toHaveValue("Ana Souza");
  });

  it("CA11: o Professor não tem TEACHERS e não vê o formulário", async () => {
    setup({ role: "TEACHER", path: EDIT });
    await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
    expect(screen.queryByLabelText("Nome Completo *")).toBeNull();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA11: a 360 px a tela não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    await open();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("TeacherEditPage, endereço (R3, issue 894)", () => {
  it("CA3: sem endereço gravado o bloco começa recolhido; com endereço, abre aberto", async () => {
    const { name } = await open();
    expect(name).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Adicionar Endereço" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Rua")).toBeNull();
  });

  it("CA3: com endereço gravado abre aberto, sem o botão", async () => {
    setup({ path: EDIT });
    state.current = { ...state.current, postalCode: "01001000", street: "Praça da Sé", number: "1", district: "Sé", city: "São Paulo", state: "SP" };
    await screen.findByLabelText("Nome Completo *");
    expect(await screen.findByLabelText("Rua")).toHaveValue("Praça da Sé");
    expect(screen.queryByRole("button", { name: "Adicionar Endereço" })).toBeNull();
  });
});

describe("TeacherEditPage, acesso, unidades e cadastro (issue 1184)", () => {
  const editing = async (over: Parameters<typeof detail>[0], role?: string) => {
    const user = userEvent.setup();
    setup({ path: EDIT, role });
    state.current = detail(over);
    await screen.findByLabelText("Nome Completo *");
    return user;
  };
  const klass = { id: "c1", name: "Judô Adulto", role: "HEAD" as const, modalityId: "m2", unitName: "Norte", schedule: [] };
  const both = [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }];
  const save = () => screen.getByRole("button", { name: /^Salvar$/i });

  it("CA12: tirar a unidade com turma dele avisa quais são e trava o Salvar; marcar de novo libera", async () => {
    const user = await editing({ units: both, classes: [klass, { ...klass, id: "c2", name: "Judô Kids", role: "ASSISTANT" }] });
    await user.click(screen.getByRole("checkbox", { name: "Norte" }));
    expect(screen.getByText("Ana não pode sair da unidade Norte")).toBeInTheDocument();
    expect(screen.getByText("Titular: Judô Adulto")).toBeInTheDocument();
    expect(screen.getByText("Auxiliar: Judô Kids")).toBeInTheDocument();
    expect(save()).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Norte" }));
    expect(save()).toBeEnabled();
  });

  it("CA12: o 409 do servidor lista as turmas no bloco Unidades e a tela continua aberta", async () => {
    const user = await editing({ units: both });
    server.use(http.put("/api/v1/teachers/t1", () => HttpResponse.json({ code: "TEACHER_UNIT_IN_USE", message: "x", fields: [{ field: "class", message: "Judô Adulto · Norte" }] }, { status: 409 })));
    await user.click(screen.getByRole("checkbox", { name: "Norte" }));
    await user.click(save());
    const block = screen.getByRole("region", { name: "Unidades" });
    expect(await within(block).findByText("Judô Adulto · Norte")).toBeInTheDocument();
    expect(within(block).getByText(/titular ou auxiliar destas turmas/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Modalidades e Graduação" })).queryByText("Judô Adulto · Norte")).toBeNull();
  });

  it("CA14: tirar a unidade em que ele faz gestão avisa que ela continua", async () => {
    const user = await editing({ units: both, management: { canChange: true, units: [{ unitId: "u2", name: "Norte", enabled: true, invitePending: false }] } });
    expect(screen.queryByText(/continua ligada/)).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "Norte" }));
    expect(screen.getByText("A gestão de Norte continua ligada. Para tirar, use Pessoas › Administradores.")).toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it("CA16: a modalidade desativada na academia aparece como mantida", async () => {
    await editing({ classes: [{ ...klass, modalityId: "m9", unitName: "Centro" }], modalities: [...detail().modalities, { id: "m9", name: "Capoeira", levelId: null, level: null, degree: null, levelColor: null, levelSecondaryColor: null }] });
    expect(screen.getByText("Desativada na academia, continua no cadastro: Capoeira.")).toBeInTheDocument();
    expect(save()).toBeEnabled(); // a turma dela não trava o Salvar
  });

  it("CA17: o repetido (409) aparece no campo", async () => {
    const user = await editing({});
    server.use(http.put("/api/v1/teachers/t1", () => HttpResponse.json({ code: "CONFLICT", message: "x", fields: [{ field: "email", message: "Este e-mail já é de Bia." }, { field: "cpf", message: "Este CPF já é de Bia." }] }, { status: 409 })));
    await user.click(save());
    expect(await screen.findByText("Este e-mail já é de Bia.")).toBeInTheDocument();
    expect(screen.getByText("Este CPF já é de Bia.")).toBeInTheDocument();
  });

  it("CA20: com o convite pendente, trocar o e-mail avisa que o anterior deixa de valer", async () => {
    const user = await editing({ access: "PENDING" });
    const field = screen.getByLabelText("E-mail *");
    await user.clear(field);
    await user.type(field, "ANA@alfa.test");
    expect(screen.queryByText(/convite anterior deixa de valer/)).toBeNull();
    await user.clear(field);
    await user.type(field, "outra@alfa.test");
    expect(screen.getByText("O convite anterior deixa de valer. Depois de salvar, dê o acesso de novo.")).toBeInTheDocument();
  });

  it("CA21: e-mail e CPF só de leitura quando ele também dá aula fora do alcance, e o resto salva mesmo sem e-mail", async () => {
    const user = await editing({ canChangeIdentity: false, email: null }, "ADMINISTRATOR");
    expect(screen.getByLabelText("E-mail *")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("CPF (Opcional)")).toHaveAttribute("readonly");
    expect(screen.getByText("Este professor também dá aula em outra unidade. Peça ao Coordenador para mudar o e-mail ou o CPF.")).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ method: "PUT", body: { email: null, cpf: null } });
  });

  it("#1185 CA11 (RN-PRO-05): tirar de todas as minhas unidades avisa antes, salva sem foto nem convite e volta à lista com confirmação", async () => {
    const user = await editing({ canChangeIdentity: false, access: "ENDED" }, "ADMINISTRATOR");
    server.use(
      http.put("/api/v1/teachers/t1", async ({ request }) => {
        sent.push({ method: "PUT", url: "/teachers/t1", body: await request.json() });
        return new HttpResponse(null, { status: 204 });
      }),
    );
    expect(screen.queryByText(/deixa de ver este cadastro/)).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "Centro" }));
    expect(screen.getByText("Ao salvar, Ana sai das suas unidades e você deixa de ver este cadastro. As turmas dele nas outras unidades não mudam. Só o Coordenador pode trazê-lo de volta.")).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/professores"));
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Ana Souza saiu das suas unidades.");
    expect(sent).toEqual([expect.objectContaining({ method: "PUT", body: expect.objectContaining({ unitIds: [] }) })]);
  });

  it("#1185 CA11: quem alcança todas as unidades continua obrigado a escolher uma", async () => {
    const user = await editing({});
    await user.click(screen.getByRole("checkbox", { name: "Centro" }));
    expect(screen.queryByText(/deixa de ver este cadastro/)).toBeNull();
    await user.click(save());
    expect(sent).toEqual([]);
    expect(within(screen.getByRole("region", { name: "Unidades" })).getByText("Escolha ao menos uma unidade.")).toBeInTheDocument();
  });

  it("#1185 CA9: com turma ativa na unidade, o aviso é o das turmas e o Salvar trava", async () => {
    const user = await editing({ canChangeIdentity: false, classes: [{ ...klass, unitName: "Centro" }] }, "ADMINISTRATOR");
    await user.click(screen.getByRole("checkbox", { name: "Centro" }));
    expect(screen.getByText("Ana não pode sair da unidade Centro")).toBeInTheDocument();
    expect(screen.queryByText(/deixa de ver este cadastro/)).toBeNull();
    expect(save()).toBeDisabled();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA24: os avisos a 360 px não têm violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const user = await editing({ units: both, classes: [klass], canChangeIdentity: false, management: { canChange: true, units: [{ unitId: "u2", name: "Norte", enabled: true, invitePending: false }] } });
    await user.click(screen.getByRole("checkbox", { name: "Norte" }));
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
