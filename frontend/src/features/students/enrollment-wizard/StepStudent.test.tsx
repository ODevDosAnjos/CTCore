import { useState, type ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { SessionProvider, useSession } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { StepStudent } from "./StepStudent";
import { emptyStudentDraft, type WizardStudent } from "./types";

// FormData do jsdom não passa pelo fetch do Node: o envio da foto é trocado por um duplo.
const photo = vi.hoisted(() => vi.fn());
vi.mock("../useStudentRecord", async (original) => ({ ...(await original<typeof import("../useStudentRecord")>()), uploadStudentPhoto: photo }));

const ADULT_CPF = "52998224725";
const NEW_CPF = "11144477735";
const CENTRO = "00000000-0000-0000-0000-000000000021";

const onConfirm = vi.fn<(s: WizardStudent, photoFailed?: boolean) => void>();
const onCancel = vi.fn();
type Initial = Partial<ReturnType<typeof emptyStudentDraft>>;

function Harness({ initial }: { initial?: Initial }) {
  const [draft, setDraft] = useState(() => ({ ...emptyStudentDraft(), ...initial }));
  return <StepStudent draft={draft} onDraft={setDraft} onConfirm={onConfirm} onCancel={onCancel} />;
}

// Como o RequireSession no app: a tela só monta com a sessão pronta; antes disso a consulta recomeça quando o vínculo chega (issue 967).
function Ready({ children }: { children: ReactNode }) {
  return useSession().state.status === "ready" ? children : null;
}

async function setup(initial?: Initial) {
  await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@exemplo.com", password: "segredo123" }) });
  render(
    <ThemeProvider>
      <MemoryRouter>
        <SessionProvider>
          <Ready>
            <Harness initial={initial} />
          </Ready>
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  await screen.findByLabelText(/Nome completo/i);
}

const adult: Initial = { unitId: CENTRO, name: "Adulto Novo", birthDate: "1990-01-10", email: "adulto@exemplo.example", phone: "21999990000", postalCode: "01001000", street: "Rua A", number: "10", district: "Centro", city: "Rio", state: "RJ", cpf: NEW_CPF };

let body: Record<string, unknown> | undefined;
const created = { id: "00000000-0000-0000-0000-0000000009aa", name: "Adulto Novo", photoUrl: null };
function capture() {
  body = undefined;
  server.use(
    http.post("/api/v1/students", async ({ request }) => {
      body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(created, { status: 201 });
    }),
  );
}

describe("etapa 1 do assistente: cadastro completo (RF-MAT-01, RN-ALU-06)", () => {
  beforeEach(() => {
    onConfirm.mockReset();
    onCancel.mockReset();
    photo.mockReset();
  });

  it("CA4: adulto sem preencher mostra cada campo obrigatório e não envia nada", async () => {
    const user = userEvent.setup();
    capture();
    await setup();
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    expect((await screen.findAllByText("Campo obrigatório.")).length).toBeGreaterThanOrEqual(5);
    expect(body).toBeUndefined();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("CA13: o erro do Estado some na hora ao escolher o Estado, sem novo envio", async () => {
    const user = userEvent.setup();
    capture();
    await setup({ ...adult, state: "" });
    expect(screen.queryByText("Campo obrigatório.")).toBeNull(); // antes de tentar avançar não acusa
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    const estado = screen.getByLabelText("Estado");
    expect(estado).toHaveAttribute("aria-invalid", "true");
    expect(screen.getAllByText("Campo obrigatório.")).toHaveLength(1);
    await user.selectOptions(estado, "SP");
    expect(screen.queryByText("Campo obrigatório.")).toBeNull();
    expect(estado).not.toHaveAttribute("aria-invalid");
  });

  it("CA4: tudo certo cadastra com referral e contato de emergência completo", async () => {
    const user = userEvent.setup();
    capture();
    await setup({ ...adult, referral: "INSTAGRAM", emergencyName: "Contato Fictício", emergencyRelationship: "Irmã", emergencyPhone: "21988887777" });
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(body).toMatchObject({ cpf: NEW_CPF, referral: "INSTAGRAM", emergencyName: "Contato Fictício", emergencyRelationship: "Irmã", emergencyPhone: "21988887777", registeredUnitId: CENTRO });
    expect(body).not.toHaveProperty("guardians");
    expect(onConfirm.mock.calls[0][0].id).toBe(created.id);
  });

  it("CA6: contato de emergência com só um campo pede os outros; os três vazios seguem sem contato", async () => {
    const user = userEvent.setup();
    capture();
    await setup({ ...adult, emergencyName: "Só o nome" });
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    expect(await screen.findAllByText("Informe nome, parentesco e telefone do contato, ou deixe os três em branco.")).not.toHaveLength(0);
    expect(body).toBeUndefined();
    await user.clear(screen.getByLabelText("Nome do Contato"));
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(body).toMatchObject({ emergencyName: null, emergencyRelationship: null, emergencyPhone: null });
  });

  it("CA1 (item 659): o CPF completo e válido é conferido sozinho, uma vez, com o indicador; 10 dígitos ou inválido não consulta; sem Buscar", async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.url.includes("/students/lookup")) asked.push(new URL(request.url).searchParams.get("cpf")!);
    });
    await setup();
    expect(screen.queryByRole("button", { name: /^Buscar$/i })).toBeNull();
    await user.type(screen.getByLabelText(/CPF do aluno/i), NEW_CPF.slice(0, 10));
    await user.type(screen.getByLabelText(/CPF do aluno/i), "0"); // 11 dígitos, dígito verificador errado
    expect(asked).toEqual([]);
    await user.clear(screen.getByLabelText(/CPF do aluno/i));
    await user.type(screen.getByLabelText(/CPF do aluno/i), NEW_CPF);
    expect(await screen.findByText("CPF Novo")).toBeInTheDocument();
    expect(asked).toEqual([NEW_CPF]);
    server.events.removeAllListeners();
  });

  it("CA7: CPF existente mostra só nome e situação, esconde o cadastro e confirma; CPF novo mantém o cadastro", async () => {
    const user = userEvent.setup();
    await setup();
    await user.type(screen.getByLabelText(/CPF do aluno/i), NEW_CPF);
    expect(await screen.findByText("CPF Novo")).toBeInTheDocument();
    expect(screen.getByLabelText(/Nome completo/i)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/CPF do aluno/i));
    await user.type(screen.getByLabelText(/CPF do aluno/i), ADULT_CPF);
    expect(await screen.findByText("Aluno Adulto Fictício")).toBeInTheDocument();
    expect(screen.getByText("Aluno Encontrado", { selector: ".sr-only" })).toBeInTheDocument();
    expect(screen.getByText("Matrícula Nova")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Nome completo/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: /^É Este Aluno, Continuar$/i }));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ name: "Aluno Adulto Fictício" }));
  });

  it("CA2 (item 659): aluno com rascunho oferece Continuar matrícula e Começar de novo", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/students/lookup", () =>
        HttpResponse.json({ id: "00000000-0000-0000-0000-000000000701", name: "Aluno Adulto Fictício", photoUrl: null, enrollmentStatus: "NONE", draftStep: "SUMMARY" }),
      ),
    );
    await setup();
    await user.type(screen.getByLabelText(/CPF do aluno/i), ADULT_CPF);
    await user.click(await screen.findByRole("button", { name: /^Continuar matrícula$/i }));
    expect(onConfirm).toHaveBeenLastCalledWith(expect.objectContaining({ draftStep: "SUMMARY" }));
    expect(screen.queryByRole("button", { name: /^É Este Aluno, Continuar$/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Começar de novo$/i }));
    expect(onConfirm).toHaveBeenLastCalledWith(expect.objectContaining({ draftStep: null }), false, true);
  });

  it("CA3 (item 659): o erro do servidor num campo some assim que o campo muda", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/v1/students", () => HttpResponse.json({ code: "VALIDATION", message: "x", fields: [{ field: "state", message: "Estado inválido." }] }, { status: 400 })));
    await setup(adult);
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    expect(await screen.findByText("Estado inválido.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Estado"), "SP");
    expect(screen.queryByText("Estado inválido.")).toBeNull();
  });

  it("CA4 (item 659): o corte da foto tem só ampliação e arrastar, sem as posições", async () => {
    const user = userEvent.setup();
    URL.createObjectURL = vi.fn(() => "blob:foto");
    URL.revokeObjectURL = vi.fn();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
    await setup(adult);
    await user.upload(screen.getByLabelText("Arquivo da Foto"), new File(["x"], "foto.png", { type: "image/png" }));
    expect(await screen.findByRole("slider", { name: /^Ampliação$/i })).toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: /^Posição Horizontal$/i })).toBeNull();
    expect(screen.queryByRole("slider", { name: /^Posição Vertical$/i })).toBeNull();
  });

  it("CA5 (item 659): a foto escolhida vai com o cadastro e não avisa falha quando o envio dá certo", async () => {
    const user = userEvent.setup();
    capture();
    photo.mockResolvedValue({ ...created, photoUrl: "/foto.png" });
    await setup({ ...adult, photo: new Blob(["x"], { type: "image/png" }) });
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ id: created.id, photoUrl: "/foto.png" }), false));
    expect(photo).toHaveBeenCalledWith(created.id, expect.any(Blob));
  });

  it("CA7: CPF de aluno existente: Continuar confirma o encontrado, sem cadastrar outro", async () => {
    const user = userEvent.setup();
    capture();
    await setup();
    await user.type(screen.getByLabelText(/CPF do aluno/i), ADULT_CPF);
    expect(await screen.findByText("Aluno Adulto Fictício")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    expect(body).toBeUndefined();
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ name: "Aluno Adulto Fictício" }));
  });

  it("CA8: nome e nascimento iguais a um aluno existente mostram o aviso, com as duas saídas", async () => {
    const user = userEvent.setup();
    server.use(
      http.post("/api/v1/students", () =>
        HttpResponse.json(
          { code: "STUDENT_POSSIBLE_DUPLICATE", message: "x", fields: [{ field: "id", message: "00000000-0000-0000-0000-000000000701" }, { field: "name", message: "Criança Igual" }, { field: "photoUrl", message: "" }] },
          { status: 409 },
        ),
      ),
    );
    await setup({ ...adult, cpf: "", birthDate: "2018-04-05", name: "Criança Igual" });
    await user.type(screen.getByLabelText("Nome do Responsável"), "Mãe Fictícia");
    await user.type(screen.getByLabelText("CPF do Responsável"), NEW_CPF);
    await user.type(screen.getByLabelText("E-mail do Responsável"), "mae@exemplo.example");
    await user.type(screen.getByLabelText("Celular do Responsável"), "21999990000");
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    expect(await screen.findByText(/Já existe Criança Igual com esta data de nascimento/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Cadastrar Mesmo Assim$/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Usar o Aluno Existente$/i }));
    expect(await screen.findByText("Criança Igual")).toBeInTheDocument();
  });

  it("CA5: arquivo inválido mostra a mensagem; falha no envio da foto avisa e o assistente segue", async () => {
    const user = userEvent.setup({ applyAccept: false });
    capture();
    photo.mockRejectedValue(new Error("falhou"));
    await setup({ ...adult, photo: new Blob(["x"], { type: "image/png" }) });
    await user.upload(screen.getByLabelText("Arquivo da Foto"), new File(["x"], "doc.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("Use uma imagem PNG, JPG ou WebP.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Continuar$/i }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ id: created.id }), true));
    expect(photo).toHaveBeenCalledWith(created.id, expect.any(Blob));
  });

  it("CA9: menor sem responsável mostra o aviso e desabilita Continuar; com responsável habilita; segundo responsável e financeira", async () => {
    const user = userEvent.setup();
    await setup({ ...adult, cpf: "", birthDate: "2018-04-05" });
    expect(screen.getByText("Menor de idade: vincule ao menos um responsável.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Continuar$/i })).toBeDisabled();
    expect(screen.getByLabelText(/CPF do aluno \(opcional para menor\)/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Nome do Responsável"), "Mãe Fictícia");
    expect(screen.getByRole("button", { name: /^Continuar$/i })).toBeEnabled();
    expect(screen.queryByText("Menor de idade: vincule ao menos um responsável.")).toBeNull();
    await user.type(screen.getByLabelText("CPF do Responsável"), ADULT_CPF);
    expect(screen.getByText("CPF ***.982.***-25")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Adicionar Segundo Responsável$/i }));
    expect(screen.getAllByLabelText("Nome do Responsável")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^Adicionar Segundo Responsável$/i })).toBeNull();
    const [first, second] = screen.getAllByRole("checkbox", { name: /^Responsável Financeira$/i });
    expect(first).toBeChecked();
    await user.click(second);
    expect(second).toBeChecked();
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
