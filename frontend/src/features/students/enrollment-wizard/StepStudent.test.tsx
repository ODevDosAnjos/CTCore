import { useState, type ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { SessionProvider, useSession } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { StepStudent, type StudentProblem } from "./StepStudent";
import { emptyStudentDraft, type WizardStudent } from "./types";

const ADULT_CPF = "52998224725";
const NEW_CPF = "11144477735";

const onConfirm = vi.fn<(s: WizardStudent) => void>();
const onContinue = vi.fn();
const onResume = vi.fn();
const onRestart = vi.fn();
const onClear = vi.fn();
const onCancel = vi.fn();
type Initial = Partial<ReturnType<typeof emptyStudentDraft>>;

function Harness({ initial, problem }: { initial?: Initial; problem?: StudentProblem }) {
  const [draft, setDraft] = useState(() => ({ ...emptyStudentDraft(), ...initial }));
  return <StepStudent draft={draft} onDraft={setDraft} problem={problem} onClear={onClear} onConfirm={onConfirm} onContinue={onContinue} onResume={onResume} onRestart={onRestart} onCancel={onCancel} />;
}

// Como o RequireSession no app: a tela só monta com a sessão pronta; antes disso a consulta recomeça quando o vínculo chega (issue 967).
function Ready({ children }: { children: ReactNode }) {
  return useSession().state.status === "ready" ? children : null;
}

async function setup(initial?: Initial, problem?: StudentProblem) {
  await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@exemplo.com", password: "segredo123" }) });
  render(
    <ThemeProvider>
      <MemoryRouter>
        <SessionProvider>
          <Ready>
            <Harness initial={initial} problem={problem} />
          </Ready>
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  await screen.findByLabelText(/Nome completo/i);
}

const adult: Initial = { name: "Adulto Novo", birthDate: "1990-01-10", email: "adulto@exemplo.example", phone: "21999990000", postalCode: "01001000", street: "Rua A", number: "10", district: "Centro", city: "Rio", state: "RJ", cpf: NEW_CPF };
const next = () => screen.getByRole("button", { name: /^Continuar$/i });
const found = { id: "00000000-0000-0000-0000-000000000701", name: "Aluno Adulto Fictício", photoUrl: null };

describe("etapa 1 do assistente: blocos e CPF (RF-MAT-01, RN-ALU-06, RN-MAT-19, 24)", () => {
  beforeEach(() => {
    for (const f of [onConfirm, onContinue, onResume, onRestart, onClear, onCancel]) f.mockReset();
  });

  it("CA10: os blocos aparecem em ordem, sem foto, Como conheceu nem unidade; nada é cadastrado", async () => {
    const user = userEvent.setup();
    const posted = vi.fn();
    server.use(http.post("/api/v1/students", () => (posted(), HttpResponse.json({}, { status: 201 }))));
    await setup();
    expect(screen.queryByRole("button", { name: "Adicionar Endereço" })).toBeNull();
    expect(screen.queryByLabelText(/Arquivo da Foto|Como Conheceu|Unidade de Cadastro/)).toBeNull();
    await user.click(next());
    expect((await screen.findAllByText("Campo obrigatório.")).length).toBeGreaterThanOrEqual(2);
    expect(onContinue).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/Nome completo/i), "Adulto Novo");
    await user.type(screen.getByLabelText(/Data de nascimento/i), "1990-01-10");
    await user.type(screen.getByLabelText(/CPF do aluno/i), NEW_CPF);
    await user.type(screen.getByLabelText(/^E-mail( \*)?$/), "adulto@exemplo.example");
    await user.type(screen.getByLabelText(/Celular/), "21999990000");
    expect(await screen.findByRole("button", { name: "Adicionar Endereço" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/^CEP/)).toBeNull();
    expect(posted).not.toHaveBeenCalled();
  });

  it("CA10: data no futuro e e-mail inválido acusam sem clicar em Continuar", async () => {
    const user = userEvent.setup();
    await setup();
    await user.type(screen.getByLabelText(/Data de nascimento/i), "2999-01-01");
    expect(screen.getByText("A data de nascimento não pode ser no futuro.")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^E-mail( \*)?$/), "torto");
    await user.tab();
    expect(screen.getByText("Informe um e-mail válido.")).toBeInTheDocument();
  });

  it("CA13: o erro do Estado some na hora ao escolher o Estado, sem novo envio", async () => {
    server.use(http.get("/api/v1/postal-codes/:cep", () => HttpResponse.json({}, { status: 404 })));
    const user = userEvent.setup();
    await setup({ ...adult, state: "" });
    expect(screen.queryByText("Campo obrigatório.")).toBeNull();
    await user.click(next());
    const estado = screen.getByLabelText(/^Estado/);
    expect(estado).toHaveAttribute("aria-invalid", "true");
    await user.selectOptions(estado, "SP");
    expect(estado).not.toHaveAttribute("aria-invalid");
    expect(onContinue).not.toHaveBeenCalled();
  });

  it("tudo certo avança; contato de emergência com um campo só pede os outros", async () => {
    const user = userEvent.setup();
    await setup({ ...adult, emergencyName: "Só o nome" });
    await user.click(next());
    expect(await screen.findAllByText("Informe nome, parentesco e telefone do contato, ou deixe os três em branco.")).not.toHaveLength(0);
    expect(onContinue).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText("Nome do Contato"));
    await user.click(next());
    expect(onContinue).toHaveBeenCalledWith(false);
  });

  it("CA1 (item 659): o CPF completo e válido é conferido sozinho, uma vez, com o indicador; inválido não consulta", async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.url.includes("/students/lookup")) asked.push(new URL(request.url).searchParams.get("cpf")!);
    });
    await setup();
    await user.type(screen.getByLabelText(/CPF do aluno/i), NEW_CPF.slice(0, 10) + "0");
    expect(asked).toEqual([]);
    await user.clear(screen.getByLabelText(/CPF do aluno/i));
    await user.type(screen.getByLabelText(/CPF do aluno/i), NEW_CPF);
    expect(await screen.findByText("CPF Novo")).toBeInTheDocument();
    expect(asked).toEqual([NEW_CPF]);
    expect(onClear).toHaveBeenCalledWith(NEW_CPF);
    server.events.removeAllListeners();
  });

  it("CA9: CPF de aluno existente mostra um cartão com um botão só, sem Continuar nem Cancelar no rodapé", async () => {
    const user = userEvent.setup();
    await setup();
    await user.type(screen.getByLabelText(/CPF do aluno/i), ADULT_CPF);
    expect(await screen.findByText("Aluno Adulto Fictício")).toBeInTheDocument();
    expect(screen.getByText("Já Tem Cadastro na Academia")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Nome completo/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Continuar|Cancelar)$/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^É Este Aluno, Continuar$/i }));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ name: "Aluno Adulto Fictício" }));
  });

  it("CA9 e CA16: com rascunho há só Continuar matrícula e Começar de novo, e o duplo clique age uma vez", async () => {
    const user = userEvent.setup();
    server.use(http.get("/api/v1/students/lookup", () => HttpResponse.json({ ...found, draftStep: "SUMMARY" })));
    let release: () => void = () => {};
    onResume.mockImplementation(() => new Promise<void>((r) => (release = r)));
    onRestart.mockImplementation(() => new Promise<void>(() => {}));
    await setup();
    await user.type(screen.getByLabelText(/CPF do aluno/i), ADULT_CPF);
    await user.dblClick(await screen.findByRole("button", { name: /^Continuar matrícula$/i }));
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /^É Este Aluno, Continuar$/i })).toBeNull();
    release();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Começar de novo$/i })).toBeEnabled());
    await user.dblClick(screen.getByRole("button", { name: /^Começar de novo$/i }));
    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it("CA9: CPF de quem ainda não é aluno, com matrícula em andamento, oferece retomar", async () => {
    const user = userEvent.setup();
    server.use(http.get("/api/v1/enrollment-drafts", () => HttpResponse.json({ step: "MODALITIES", updatedAt: "2026-01-01T00:00:00Z", data: { student: { name: "Pessoa em Andamento" } } })));
    await setup();
    await user.type(screen.getByLabelText(/CPF do aluno/i), NEW_CPF);
    expect(await screen.findByText("Pessoa em Andamento")).toBeInTheDocument();
    expect(onClear).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /^Começar de novo$/i }));
    expect(await screen.findByLabelText(/Nome completo/i)).toBeInTheDocument();
    expect(onRestart).toHaveBeenCalledWith(undefined, NEW_CPF);
  });

  it("a recusa do servidor num campo some assim que o campo muda", async () => {
    const user = userEvent.setup();
    await setup(adult, { fields: { state: "Estado inválido." } });
    expect(screen.getByText("Estado inválido.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/^Estado/), "SP");
    expect(screen.queryByText("Estado inválido.")).toBeNull();
  });

  it("CA8: nome e nascimento iguais a um aluno existente mostram o aviso, com as duas saídas", async () => {
    const user = userEvent.setup();
    await setup(adult, { possible: { id: found.id, name: "Pessoa Igual", photoUrl: null } });
    expect(screen.getByText(/Já existe Pessoa Igual com esta data de nascimento/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Cadastrar Mesmo Assim$/i }));
    expect(onContinue).toHaveBeenCalledWith(true);
    await user.click(screen.getByRole("button", { name: /^Usar o Aluno Existente$/i }));
    expect(screen.getByRole("button", { name: /^É Este Aluno, Continuar$/i })).toBeInTheDocument();
  });

  it("CA11: responsável já cadastrado é nomeado, preenche o contato vazio e copia o endereço", async () => {
    server.use(http.get("/api/v1/postal-codes/:cep", () => HttpResponse.json({}, { status: 404 })));
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/guardians/lookup", () =>
        HttpResponse.json({ name: "Ana Fictícia", email: "ana@exemplo.example", phone: "21988887777", address: { postalCode: "01001000", street: "Rua B", number: "20", complement: null, district: "Sul", city: "Rio", state: "RJ" } }),
      ),
    );
    await setup({ name: "Criança Nova", birthDate: "2018-04-05" });
    await user.type(screen.getByLabelText("CPF do Responsável"), ADULT_CPF);
    expect(await screen.findByText("Já cadastrada: Ana Fictícia")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail do Responsável")).toHaveValue("ana@exemplo.example");
    const same = await screen.findByRole("button", { name: "Mesmo endereço de Ana" });
    expect(screen.queryByLabelText(/^Rua/)).toBeNull();
    await user.click(same);
    // issue 1292: o bloco recolhido abre já preenchido.
    expect(screen.getByLabelText(/^Rua/)).toHaveValue("Rua B");
    expect(screen.queryByRole("button", { name: "Adicionar Endereço" })).toBeNull();
  });

  const noAddress = [null, { postalCode: null, street: null, number: null, complement: null, district: null, city: null, state: null }];
  it.each(noAddress)("issue 1292: irmão sem endereço (%j) não oferece copiar nem quebra a tela", async (address) => {
    server.use(http.get("/api/v1/guardians/lookup", () => HttpResponse.json({ name: "Ana Fictícia", email: "ana@exemplo.example", phone: "21988887777", address })));
    const user = userEvent.setup();
    await setup({ name: "Criança Nova", birthDate: "2018-04-05" });
    await user.type(screen.getByLabelText("CPF do Responsável"), ADULT_CPF);
    expect(await screen.findByText("Já cadastrada: Ana Fictícia")).toBeInTheDocument();
    const same = screen.queryByRole("button", { name: "Mesmo endereço de Ana" });
    if (same) await user.click(same);
    expect(screen.getByRole("button", { name: /^Continuar$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mesmo endereço de Ana" })).toBeNull();
  });

  const noAddressAdult: Initial = { ...adult, postalCode: "", street: "", number: "", district: "", city: "", state: "" };

  it("issue 1292: sem endereço, o bloco fica recolhido e Continuar avança", async () => {
    const user = userEvent.setup();
    await setup(noAddressAdult);
    expect(screen.getByRole("button", { name: "Adicionar Endereço" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/^CEP/)).toBeNull();
    await user.click(next());
    expect(onContinue).toHaveBeenCalledWith(false);
  });

  it("issue 1292: endereço parcial acusa o que falta; Limpar Endereço libera", async () => {
    server.use(http.get("/api/v1/postal-codes/:cep", () => HttpResponse.json({}, { status: 404 })));
    const user = userEvent.setup();
    await setup(noAddressAdult);
    await user.click(screen.getByRole("button", { name: "Adicionar Endereço" }));
    expect(screen.getByText(/ou deixe tudo em branco/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^CEP/)).not.toHaveAttribute("aria-required");
    expect(screen.queryByRole("button", { name: "Limpar Endereço" })).toBeNull();
    await user.type(screen.getByLabelText(/^CEP/), "01001000");
    await user.click(next());
    expect(await screen.findAllByText("Campo obrigatório.")).toHaveLength(5);
    expect(onContinue).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Limpar Endereço" }));
    expect(screen.getByLabelText(/^CEP/)).toHaveValue("");
    expect(screen.queryByText("Campo obrigatório.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Limpar Endereço" })).toBeNull();
    await user.click(next());
    expect(onContinue).toHaveBeenCalledWith(false);
  });

  it("menor sem responsável mostra o aviso e desabilita Continuar; segundo responsável e financeira", async () => {
    const user = userEvent.setup();
    await setup({ name: "Criança Nova", birthDate: "2018-04-05" });
    expect(screen.getByText("Menor de idade: vincule ao menos um responsável.")).toBeInTheDocument();
    expect(next()).toBeDisabled();
    expect(screen.getByLabelText(/CPF do aluno \(opcional para menor\)/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Nome do Responsável"), "Mãe Fictícia");
    expect(next()).toBeEnabled();
    await user.type(screen.getByLabelText("CPF do Responsável"), ADULT_CPF);
    expect(screen.getByText("CPF ***.982.***-25")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Adicionar Segundo Responsável$/i }));
    const [first, second] = screen.getAllByRole("checkbox", { name: /^Responsável Financeiro$/i });
    expect(first).toBeChecked();
    await user.click(second);
    expect(first).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: /^Remover Responsável$/i }));
    expect(screen.getAllByLabelText("Nome do Responsável")).toHaveLength(1);
  });

  it("Cancelar volta à lista", async () => {
    const user = userEvent.setup();
    await setup();
    await user.click(screen.getByRole("button", { name: /^Cancelar$/i }));
    expect(onCancel).toHaveBeenCalled();
  });
});
