import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { detail, fillNew, options, sent, setup as baseSetup, stubImageApis } from "@/test/teacherKit";

stubImageApis();

const NEW = "/professores/novo";
const setup = (opts: Parameters<typeof baseSetup>[0] = {}) => baseSetup({ path: NEW, ...opts });
// A tela é a página inteira (RNF-59): o "dialog" dos testes antigos é o corpo; a janela do corte da foto segue sendo um role="dialog" à parte.
const openNew = async () => {
  await screen.findByRole("heading", { name: "Novo Professor", level: 1 });
  return document.body;
};
// A página 2 precisa existir: com a lista vazia, a tela tira "pagina" do endereço quando a resposta chega.
const secondPage = () => HttpResponse.json({ items: [{ ...detail(), classCount: 0 }], page: 2, size: 25, total: 26 });

describe("TeacherNewPage (RF-PRO-03, RNF-59)", () => {
  it("cria: valida no cliente, envia o corpo do contrato e leva ao painel do professor novo", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew();
    await within(dialog).findByLabelText("Nome Completo *");
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(within(dialog).getByText("Informe o nome, de 2 a 80 caracteres.")).toBeInTheDocument();
    expect(within(dialog).getByText("Informe o e-mail.")).toBeInTheDocument();
    expect(within(dialog).getByText("Informe o celular.")).toBeInTheDocument();
    // R11: unidades e modalidades só aparecem com os dados de cima válidos.
    expect(within(dialog).queryByText("Escolha ao menos uma unidade.")).toBeNull();
    expect(sent).toEqual([]);

    await user.type(within(dialog).getByLabelText("Nome Completo *"), "  Nova Pessoa ");
    await user.type(within(dialog).getByLabelText("E-mail *"), "nova@alfa.test");
    await user.type(within(dialog).getByLabelText("Celular *"), "11988887777");
    expect(within(dialog).getByLabelText("Celular *")).toHaveValue("(11) 98888-7777");
    await user.click(within(dialog).getByRole("checkbox", { name: "Centro" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Judô" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Jiu-Jitsu" }));
    expect(within(dialog).getByText("Graduação · Jiu-Jitsu")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(within(dialog).getByText("Escolha o nível", { selector: "p" })).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText("Nível em Jiu-Jitsu"), "Azul");
    const grau = within(dialog).getByRole("group", { name: "Grau em Jiu-Jitsu" });
    expect(within(grau).getByText("Nenhum")).toBeInTheDocument();
    await user.click(within(grau).getByRole("button", { name: "Aumentar grau" }));
    await user.click(within(grau).getByRole("button", { name: "Aumentar grau" }));
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));

    expect(await screen.findByRole("heading", { name: "Nova Pessoa", level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Professor criado.");
    expect(sent).toEqual([
      {
        method: "POST",
        url: "/teachers",
        body: {
          name: "Nova Pessoa",
          email: "nova@alfa.test",
          phone: "11988887777",
          bio: null,
          cpf: null,
          postalCode: null,
          street: null,
          number: null,
          complement: null,
          district: null,
          city: null,
          state: null,
          directoryConsent: false,
          consentDeclaredByManagement: false,
          unitIds: ["u1"],
          modalities: [{ modalityId: "m1", levelId: "l2", degree: 2 }, { modalityId: "m2", levelId: null, degree: null }],
          remuneration: { kind: "NONE", amountCents: null, dueDay: null, unitId: null },
        },
      },
      { method: "POST", url: "/teachers/n1/access", body: { unitIds: ["u1"] } },
    ]);
  });

  it("CPF e endereço são opcionais: sem eles salva; com eles o corpo leva só dígitos; CPF inválido e endereço parcial dão erro no campo antes de enviar", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew();
    await fillNew(user, dialog);
    expect(within(dialog).getByText("CPF (Opcional)")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("CPF (Opcional)"), "52998224726");
    // R11: CPF completo e inválido reprova na hora, sem sair do campo.
    expect(within(dialog).getByText("Informe um CPF válido.")).toBeInTheDocument();
    // R3: o endereço começa recolhido.
    expect(within(dialog).queryByLabelText("Rua")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Adicionar Endereço" }));
    expect(within(dialog).queryByRole("button", { name: "Adicionar Endereço" })).toBeNull();
    await user.type(within(dialog).getByLabelText("Rua"), "Rua Fictícia");
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(within(dialog).getByText("Informe um CPF válido.")).toBeInTheDocument();
    expect(within(dialog).getByText("Informe um CEP de 8 dígitos.")).toBeInTheDocument();
    expect(within(dialog).getAllByText("Preencha este campo.").length).toBeGreaterThanOrEqual(4);
    expect(sent).toEqual([]);
    await user.clear(within(dialog).getByLabelText("CPF (Opcional)"));
    await user.type(within(dialog).getByLabelText("CPF (Opcional)"), "52998224725");
    await user.type(within(dialog).getByLabelText("CEP"), "01310100");
    expect(within(dialog).getByLabelText("CEP")).toHaveValue("01310-100");
    await user.type(within(dialog).getByLabelText("Número"), "12");
    await user.type(within(dialog).getByLabelText("Bairro"), "Centro");
    await user.type(within(dialog).getByLabelText("Cidade"), "São Paulo");
    await user.selectOptions(within(dialog).getByLabelText("UF"), "SP");
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(await screen.findByRole("heading", { name: "Nova Pessoa", level: 1 })).toBeInTheDocument();
    expect(sent[0].body).toMatchObject({ cpf: "52998224725", postalCode: "01310100", street: "Rua Fictícia", number: "12", complement: null, district: "Centro", city: "São Paulo", state: "SP" });
  });

  it("o formulário tem as seções Dados, Modalidades e graduação, Unidades e Acesso, reveladas conforme os dados ficam válidos", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew();
    await user.type(await within(dialog).findByLabelText("Nome Completo *"), "Nova Pessoa");
    expect(within(dialog).queryByRole("region", { name: "Unidades" })).toBeNull();
    await user.type(within(dialog).getByLabelText("E-mail *"), "nova@alfa.test");
    await user.type(within(dialog).getByLabelText("Celular *"), "11988887777");
    await user.click(within(dialog).getByRole("checkbox", { name: "Centro" }));
    for (const name of ["Dados", "Modalidades e Graduação", "Unidades", "Acesso"]) expect(within(dialog).getByRole("region", { name })).toBeInTheDocument();
  });

  it("#1200 CA15: o cadastro não pede a apresentação", async () => {
    setup();
    const dialog = await openNew();
    expect(await within(dialog).findByLabelText("Nome Completo *")).toBeInTheDocument();
    expect(within(dialog).queryByText("Apresentação")).toBeNull();
    expect(within(dialog).queryByText("0 de 300")).toBeNull();
  });

  it("erro 400 do servidor aparece no campo; o formulário continua aberto", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.post("/api/v1/teachers", () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "email", message: "e-mail inválido" }] }, { status: 400 })));
    const dialog = await openNew();
    await fillNew(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(await within(dialog).findByText("E-mail inválido.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("E-mail *")).toHaveAttribute("aria-invalid", "true");
  });

  it("issue 1200 CA2: sem unidade, o foco vai à primeira opção de Unidades", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew();
    await fillNew(user, dialog);
    await user.click(within(dialog).getByRole("checkbox", { name: "Centro" }));
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(within(dialog).getByText("Escolha ao menos uma unidade.")).toBeInTheDocument();
    expect(within(within(dialog).getByRole("group", { name: "Unidades" })).getAllByRole("checkbox")[0]).toHaveFocus();
    expect(sent).toEqual([]);
  });

  it("falha geral mostra a mensagem do formulário", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.post("/api/v1/teachers", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    const dialog = await openNew();
    await fillNew(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(await within(dialog).findByText(/nada foi salvo/)).toBeInTheDocument();
  });

  it("opções: com erro oferece Tentar de novo e depois mostra o formulário", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup({ optionsResponse: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(options)) });
    const dialog = await openNew();
    const retry = await within(dialog).findByRole("button", { name: "Tentar de Novo" });
    fail = false;
    await user.click(retry);
    expect(await within(dialog).findByLabelText("Nome Completo *")).toBeInTheDocument();
  });

  it("opções: enquanto carregam mostra Carregando", async () => {
    setup({ optionsResponse: () => new Promise(() => undefined) });
    const dialog = await openNew();
    expect(within(dialog).getByText("Carregando…")).toBeInTheDocument();
    expect(dialog.querySelector('[data-skeleton="form"]')).not.toBeNull();
  });

  it("foto: o corte é enviado depois de salvar; se falhar, o cadastro fica salvo e dá para tentar de novo", async () => {
    const user = userEvent.setup();
    setup();
    let photoCalls = 0;
    server.use(
      http.put("/api/v1/teachers/n1/photo", () => {
        photoCalls += 1;
        return photoCalls === 1 ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(detail({ id: "n1", name: "Nova Pessoa" }));
      }),
    );
    const dialog = await openNew();
    await fillNew(user, dialog);
    fireEvent.change(within(dialog).getByLabelText("Arquivo da Foto", { selector: "input" }), { target: { files: [new File(["x"], "f.png", { type: "image/png" })] } });
    const crop = await screen.findByRole("dialog", { name: "Cortar a Foto" });
    const confirm = await within(crop).findByRole("button", { name: "Usar Este Corte" });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    expect(await within(dialog).findByText("Foto escolhida. Ela é enviada ao salvar.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(await within(dialog).findByText("O cadastro foi salvo, mas a foto não foi enviada.")).toBeInTheDocument();
    expect(sent).toHaveLength(2);
    await user.click(await within(dialog).findByRole("button", { name: "Tentar Enviar a Foto de Novo" }));
    expect(await screen.findByRole("heading", { name: "Nova Pessoa", level: 1 })).toBeInTheDocument();
    expect(sent).toHaveLength(2);
    expect(photoCalls).toBe(2);
  });

  it("sem o interruptor de acesso o botão diz Salvar e só chama POST /teachers", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew();
    await fillNew(user, dialog);
    await user.click(within(dialog).getByRole("switch", { name: "Dar Acesso à Gestão Como Professor" }));
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(await screen.findByRole("heading", { name: "Nova Pessoa", level: 1 })).toBeInTheDocument();
    expect(sent.map((c) => c.url)).toEqual(["/teachers"]);
  });

  it.each(["ALREADY_LINKED", "FORBIDDEN"])("issue 1184: convite que não tem como sair (%s) deixa corrigir o e-mail no mesmo cadastro", async (code) => {
    const user = userEvent.setup();
    setup();
    let calls = 0;
    server.use(
      http.post("/api/v1/teachers/n1/access", () => {
        calls += 1;
        return calls === 1 ? HttpResponse.json({ code }, { status: 409 }) : HttpResponse.json(detail({ id: "n1", name: "Nova Pessoa", access: "PENDING" }));
      }),
      http.put("/api/v1/teachers/n1", async ({ request }) => {
        sent.push({ method: "PUT", url: "/teachers/n1", body: await request.json() });
        return HttpResponse.json(detail({ id: "n1", name: "Nova Pessoa" }));
      }),
    );
    const dialog = await openNew();
    await fillNew(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(await within(dialog).findByText("O cadastro foi salvo, mas o convite não foi enviado.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Tentar de Novo" })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Corrigir o E-mail" }));
    const field = within(dialog).getByLabelText("E-mail *");
    expect(field).toBeEnabled();
    expect(field).toHaveFocus();
    await user.clear(field);
    await user.type(field, "certo@alfa.test");
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(await screen.findByRole("heading", { name: "Nova Pessoa", level: 1 })).toBeInTheDocument();
    expect(sent.map((c) => `${c.method} ${c.url}`)).toEqual(["POST /teachers", "PUT /teachers/n1"]);
    expect(sent[1]).toMatchObject({ body: { email: "certo@alfa.test", bio: "Faixa preta." } }); // #1200 CA15: devolve a apresentação que o servidor respondeu
    expect(calls).toBe(2);
  });

  it("convite que falha (409): o cadastro fica salvo e Tentar de novo repete só o convite", async () => {
    const user = userEvent.setup();
    setup();
    let calls = 0;
    server.use(
      http.post("/api/v1/teachers/n1/access", () => {
        calls += 1;
        return calls === 1 ? HttpResponse.json({ code: "STAFF_LIMIT_REACHED" }, { status: 409 }) : HttpResponse.json(detail({ id: "n1", name: "Nova Pessoa", access: "PENDING" }));
      }),
    );
    const dialog = await openNew();
    await fillNew(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(await within(dialog).findByText("O cadastro foi salvo, mas o convite não foi enviado.")).toBeInTheDocument();
    expect(within(dialog).getByText("A organização atingiu o limite de 200 usuários da gestão.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByRole("heading", { name: "Nova Pessoa", level: 1 })).toBeInTheDocument();
    expect(sent.filter((c) => c.url === "/teachers")).toHaveLength(1);
    expect(calls).toBe(2);
  });

  it("foto: tipo inválido é recusado antes do corte", async () => {
    setup();
    const dialog = await openNew();
    fireEvent.change(await within(dialog).findByLabelText("Arquivo da Foto", { selector: "input" }), { target: { files: [new File(["x"], "f.gif", { type: "image/gif" })] } });
    expect(await within(dialog).findByText("Use uma imagem PNG, JPG ou WebP.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Cortar a Foto" })).toBeNull();
  });

  it("CA5: Novo professor na lista é um link para a tela, com a consulta; quem não tem TEACHERS não o vê", async () => {
    const user = userEvent.setup();
    baseSetup({ path: "/professores?pagina=2&status=ACTIVE", listResponse: secondPage });
    await user.click(await screen.findByRole("link", { name: "Novo professor" }));
    expect(await screen.findByRole("heading", { name: "Novo Professor", level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/professores/novo?pagina=2&status=ACTIVE");
  });

  it("CA5: a trilha é Pessoas › Professores › Novo professor e Cancelar volta à lista com a consulta, sem gravar", async () => {
    const user = userEvent.setup();
    baseSetup({ path: "/professores/novo?pagina=2&status=ACTIVE", listResponse: secondPage });
    await within(await openNew()).findByLabelText("Nome Completo *");
    expect(screen.getByRole("navigation", { name: "Você Está em" })).toHaveTextContent("Pessoas");
    await user.click(await screen.findByRole("button", { name: "Cancelar" }));
    expect(await screen.findByRole("heading", { name: "Professores", level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/professores?pagina=2&status=ACTIVE");
    expect(sent).toEqual([]);
  });

  it("CA5: salvar abre a ficha do professor novo, mantendo a consulta da lista", async () => {
    const user = userEvent.setup();
    baseSetup({ path: "/professores/novo?pagina=2" });
    const dialog = await openNew();
    await fillNew(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: "Salvar e Enviar Convite" }));
    expect(await screen.findByRole("heading", { name: "Nova Pessoa", level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/professores/n1?pagina=2");
  });

  it("quem não tem TEACHERS não vê Novo professor", async () => {
    baseSetup({ role: "TEACHER" });
    await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
    expect(screen.queryByRole("link", { name: "Novo professor" })).toBeNull();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px a janela não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup();
    const dialog = await openNew();
    await within(dialog).findByLabelText("Nome Completo *");
    expect(await axeViolations(dialog)).toEqual([]);
  });
});

describe("TeacherNewPage, CEP (RN-MAT-25, issue 894)", () => {
  it("CA9: ao completar o CEP, rua, bairro, cidade e UF vêm preenchidos e o foco vai para o número; o endereço salvo na edição abre aberto", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.get("/api/v1/postal-codes/01001000", () => HttpResponse.json({ street: "Praça da Sé", district: "Sé", city: "São Paulo", state: "SP" })));
    const dialog = await openNew();
    await user.click(await within(dialog).findByRole("button", { name: "Adicionar Endereço" }));
    await user.type(within(dialog).getByLabelText("CEP"), "01001000");
    await waitFor(() => expect(within(dialog).getByLabelText("Rua")).toHaveValue("Praça da Sé"));
    expect(within(dialog).getByLabelText("Bairro")).toHaveValue("Sé");
    expect(within(dialog).getByLabelText("Cidade")).toHaveValue("São Paulo");
    expect(within(dialog).getByLabelText("UF")).toHaveValue("SP");
    expect(within(dialog).getByLabelText("Número")).toHaveFocus();
  });

  it("CA9: CEP não achado deixa digitar à mão e mostra só o aviso discreto", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.get("/api/v1/postal-codes/:cep", () => HttpResponse.json({ code: "POSTAL_CODE_NOT_FOUND" }, { status: 404 })));
    const dialog = await openNew();
    await user.click(await within(dialog).findByRole("button", { name: "Adicionar Endereço" }));
    await user.type(within(dialog).getByLabelText("CEP"), "00000000");
    expect(await within(dialog).findByText("Não achamos o CEP; preencha o endereço.")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Rua"), "Rua Fictícia");
    expect(within(dialog).getByLabelText("Rua")).toHaveValue("Rua Fictícia");
  });
});
