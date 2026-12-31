import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { detail, openNew, sent, setup, state, stubImageApis } from "@/test/teacherKit";

stubImageApis();

// RN-PRO-03 (issue 660): o formulário é o mesmo na janela de cadastro e na tela de edição.
describe("TeacherForm (RN-PRO-03, RF-PRO-03, issue 660)", () => {
  it("CA1: no cadastro, desmarcar e marcar de novo a modalidade devolve o nível e o grau; modalidade nunca escolhida começa sem nível", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openNew(user);
    await user.type(await within(dialog).findByLabelText("Nome Completo *"), "Nova Pessoa");
    await user.type(within(dialog).getByLabelText("E-mail *"), "nova@alfa.test");
    await user.type(within(dialog).getByLabelText("Celular *"), "11988887777");
    await user.click(within(dialog).getByRole("checkbox", { name: /^Jiu-Jitsu$/i }));
    expect(within(dialog).getByLabelText("Nível em Jiu-Jitsu")).toHaveValue("");
    await user.selectOptions(within(dialog).getByLabelText("Nível em Jiu-Jitsu"), "Azul");
    const grau = within(dialog).getByRole("group", { name: /^Grau em Jiu-Jitsu$/i });
    await user.click(within(grau).getByRole("button", { name: /^Aumentar grau$/i }));
    await user.click(within(grau).getByRole("button", { name: /^Aumentar grau$/i }));
    await user.click(within(dialog).getByRole("checkbox", { name: /^Jiu-Jitsu$/i }));
    expect(within(dialog).queryByLabelText("Nível em Jiu-Jitsu")).toBeNull();
    await user.click(within(dialog).getByRole("checkbox", { name: /^Jiu-Jitsu$/i }));
    expect(within(dialog).getByLabelText("Nível em Jiu-Jitsu")).toHaveValue("l2");
    expect(within(within(dialog).getByRole("group", { name: /^Grau em Jiu-Jitsu$/i })).getByText("2º grau")).toBeInTheDocument();
  });

  it("CA1: na edição, desmarcar e remarcar devolve o nível e o grau gravados, e o PUT leva os mesmos", async () => {
    const user = userEvent.setup();
    setup({ path: "/professores/t1/editar" });
    await screen.findByLabelText("Nome Completo *");
    await user.click(screen.getByRole("checkbox", { name: /^Jiu-Jitsu$/i }));
    expect(screen.queryByLabelText("Nível em Jiu-Jitsu")).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: /^Jiu-Jitsu$/i }));
    expect(screen.getByLabelText("Nível em Jiu-Jitsu")).toHaveValue("l2");
    expect(within(screen.getByRole("group", { name: /^Grau em Jiu-Jitsu$/i })).getByText("3º grau")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    await screen.findByRole("heading", { name: /^Ana Souza$/i, level: 1 });
    expect(sent[0]).toMatchObject({ method: "PUT", body: { modalities: [{ modalityId: "m1", levelId: "l2", degree: 3 }] } });
  });

  it("CA1: a escolha mais recente é a lembrada (muda o nível, desmarca, marca de novo)", async () => {
    const user = userEvent.setup();
    setup({ path: "/professores/t1/editar" });
    await screen.findByLabelText("Nome Completo *");
    await user.selectOptions(screen.getByLabelText("Nível em Jiu-Jitsu"), "Branca");
    await user.click(within(screen.getByRole("group", { name: /^Grau em Jiu-Jitsu$/i })).getByRole("button", { name: /^Aumentar grau$/i }));
    await user.click(screen.getByRole("checkbox", { name: /^Jiu-Jitsu$/i }));
    await user.click(screen.getByRole("checkbox", { name: /^Jiu-Jitsu$/i }));
    expect(screen.getByLabelText("Nível em Jiu-Jitsu")).toHaveValue("l1");
    expect(within(screen.getByRole("group", { name: /^Grau em Jiu-Jitsu$/i })).getByText("1º grau")).toBeInTheDocument();
  });

  it("CA2: salvar com a graduação ligada e sem nível mostra Escolha o nível no campo e não chama a API; o grau é um contador de 0 ao máximo", async () => {
    const user = userEvent.setup();
    setup({ path: "/professores/t1/editar" });
    state.current = detail({ modalities: [{ id: "m1", name: "Jiu-Jitsu", levelId: null, level: null, degree: null, levelColor: null, levelSecondaryColor: null }] });
    await screen.findByLabelText("Nome Completo *");
    expect(screen.getByLabelText("Nível em Jiu-Jitsu")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    expect(screen.getByText("Escolha o nível", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByLabelText("Nível em Jiu-Jitsu")).toHaveAttribute("aria-invalid", "true");
    expect(sent).toEqual([]);
    await user.selectOptions(screen.getByLabelText("Nível em Jiu-Jitsu"), "Azul");
    const grau = screen.getByRole("group", { name: /^Grau em Jiu-Jitsu$/i });
    expect(within(grau).getByText("Nenhum")).toBeInTheDocument();
    for (let i = 0; i < 6; i++) await user.click(within(grau).getByRole("button", { name: /^Aumentar grau$/i }));
    expect(within(grau).getByText("4º grau")).toBeInTheDocument();
    expect(within(grau).getByRole("button", { name: /^Aumentar grau$/i })).toBeDisabled();
    expect(screen.queryByText("Escolha o nível", { selector: "p" })).toBeNull();
  });

  it("CA4: na edição, CPF inválido e endereço parcial mostram o erro no campo e não chamam a API; apagar CPF e endereço envia nulos", async () => {
    const user = userEvent.setup();
    setup({ path: "/professores/t1/editar" });
    state.current = detail({ cpf: "52998224725", postalCode: "01310100", street: "Rua Fictícia", number: "12", district: "Centro", city: "São Paulo", state: "SP" });
    await screen.findByLabelText("Nome Completo *");
    expect(screen.getByLabelText("CPF (Opcional)")).toHaveValue("529.982.247-25");
    expect(screen.getByLabelText("CEP")).toHaveValue("01310-100");
    await user.clear(screen.getByLabelText("Cidade"));
    await user.clear(screen.getByLabelText("CPF (Opcional)"));
    await user.type(screen.getByLabelText("CPF (Opcional)"), "52998224726");
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    expect(screen.getByText("Informe um CPF válido.")).toBeInTheDocument();
    expect(screen.getByText("Preencha este campo.")).toBeInTheDocument();
    expect(sent).toEqual([]);
    await user.clear(screen.getByLabelText("CPF (Opcional)"));
    for (const label of ["CEP", "Rua", "Número", "Bairro"]) await user.clear(screen.getByLabelText(label));
    await user.selectOptions(screen.getByLabelText("UF"), "");
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    await screen.findByRole("heading", { name: /^Ana Souza$/i, level: 1 });
    expect(sent[0].body).toMatchObject({ cpf: null, postalCode: null, street: null, number: null, complement: null, district: null, city: null, state: null });
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px o formulário de edição não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup({ path: "/professores/t1/editar" });
    await screen.findByLabelText("Nome Completo *");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("Remuneração no cadastro do professor (RN-PRO-10, issue 926)", () => {
  it("RN-ORG-18 (#1274): com Contas a Pagar desligada a seção some e o PUT não leva remuneração", async () => {
    const user = userEvent.setup();
    setup({ path: "/professores/t1/editar" });
    server.use(http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR"), functions: { payables: false } })));
    await screen.findByLabelText("Nome Completo *");
    await waitFor(() => expect(screen.queryByRole("radio", { name: /^Valor Fixo Mensal$/i })).toBeNull());
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    await screen.findByRole("heading", { name: /^Ana Souza$/i, level: 1 });
    expect(sent[0].body).not.toHaveProperty("remuneration");
  });

  it("o Coordenador escolhe o fixo, vê os erros de campo e o PUT leva a remuneração", async () => {
    const user = userEvent.setup();
    setup({ path: "/professores/t1/editar" });
    await screen.findByLabelText("Nome Completo *");
    expect(screen.getByRole("radio", { name: /^Não Recebe pelo Sistema$/i })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /^Valor Fixo Mensal$/i }));
    // Issue 1268: a unidade que paga é a do professor, sem escolha na tela.
    expect(screen.queryByLabelText(/Unidade que Paga/)).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    expect(screen.getByText("Informe o valor.")).toBeInTheDocument();
    expect(screen.getByText("Informe um dia de 1 a 31.")).toBeInTheDocument();
    expect(sent).toEqual([]);
    await user.type(screen.getByLabelText("Valor Mensal *"), "180000");
    await user.type(screen.getByLabelText("Dia do Vencimento *"), "15");
    expect(await axeViolations(document.body)).toEqual([]);
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    await screen.findByRole("heading", { name: /^Ana Souza$/i, level: 1 });
    expect(sent[0]).toMatchObject({ body: { remuneration: { kind: "FIXED", amountCents: 180000, dueDay: 15, unitId: "u1" } } });
  });

  it("R11: o dia inválido mostra o erro ao sair do campo, sem salvar", async () => {
    const user = userEvent.setup();
    setup({ path: "/professores/t1/editar" });
    await screen.findByLabelText("Nome Completo *");
    await user.click(screen.getByRole("radio", { name: /^Valor Variável$/i }));
    await user.type(screen.getByLabelText("Dia do Vencimento *"), "45");
    expect(screen.queryByText("Informe um dia de 1 a 31.")).toBeNull();
    await user.tab();
    expect(screen.getByText("Informe um dia de 1 a 31.")).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it("na variável não há valor; o Administrador não vê o cartão nem envia o campo", async () => {
    const user = userEvent.setup();
    const view = setup({ path: "/professores/t1/editar" });
    await screen.findByLabelText("Nome Completo *");
    await user.click(screen.getByRole("radio", { name: /^Valor Variável$/i }));
    expect(screen.queryByLabelText("Valor Mensal *")).toBeNull();
    view.unmount();
    setup({ path: "/professores/t1/editar", role: "ADMINISTRATOR" });
    await screen.findByLabelText("Nome Completo *");
    expect(screen.queryByRole("radio", { name: /^Valor Fixo Mensal$/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Salvar$/i }));
    await screen.findByRole("heading", { name: /^Ana Souza$/i, level: 1 });
    expect(sent[0].body).not.toHaveProperty("remuneration");
  });
});
