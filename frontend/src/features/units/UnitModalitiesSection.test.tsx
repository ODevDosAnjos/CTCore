import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { UnitModalitiesSection } from "./UnitModalitiesSection";

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const item = (id: string, name: string, offered: boolean, graduationEnabled = true, classCount = 0, planCount = 0) => ({ id, name, offered, classCount, planCount, graduationEnabled });

const ui = (unitId: string, unitName = "Tijuca") => (
  <ThemeProvider>
    <MemoryRouter>
      <ToastProvider>
        <UnitModalitiesSection unitId={unitId} unitName={unitName} />
      </ToastProvider>
    </MemoryRouter>
  </ThemeProvider>
);
const listing = (unit: Record<string, unknown>, canManage = true) =>
  http.get("/api/v1/units/:id/modalities", ({ params }) => HttpResponse.json({ canManage, items: unit[String(params.id)] ?? [] }));
const refusal = (fields: { field: string; message: string }[]) =>
  http.put("/api/v1/units/:id/modalities/:mid", () => HttpResponse.json({ code: "UNIT_MODALITY_IN_USE", message: "x", changed: false, fields }, { status: 409 }));

describe("UnitModalitiesSection (RF-MOD-03)", () => {
  it("CA8, issue 633 CA15: título com a unidade, grade com caixa, nome e 'N turmas · N planos' (sem graduação), link para a organização; marca e desmarca na hora", async () => {
    const user = userEvent.setup();
    const puts: unknown[] = [];
    // O servidor guarda a marcação: a busca que a escrita dispara (D2) devolve o que foi gravado.
    const rows = [item("m1", "Boxe", false, false, 5, 4), item("m2", "Judô", true, true, 1, 1)];
    server.use(
      http.get("/api/v1/units/:id/modalities", () => HttpResponse.json({ canManage: true, items: rows })),
      http.put("/api/v1/units/:id/modalities/:mid", async ({ request, params }) => {
        const body = (await request.json()) as { offered: boolean };
        puts.push([params.id, params.mid, body]);
        rows.forEach((r) => r.id === params.mid && (r.offered = body.offered));
        return HttpResponse.json(item(String(params.mid), "x", true));
      }),
    );
    render(ui(A));
    expect(await screen.findByRole("heading", { name: /^Modalidades Oferecidas na Tijuca$/i })).toBeInTheDocument();
    const boxe = await screen.findByRole("checkbox", { name: /^Boxe$/i });
    expect(boxe).not.toBeChecked();
    expect(boxe).toHaveAccessibleDescription("5 turmas · 4 planos");
    expect(screen.getByRole("checkbox", { name: /^Judô$/i })).toHaveAccessibleDescription("1 turma · 1 plano");
    expect(screen.queryByText(/Graduação/)).toBeNull();
    expect(screen.getByRole("list")).toHaveClass("grid", "sm:grid-cols-2", "lg:grid-cols-3", "xl:grid-cols-4");
    expect(screen.getByRole("link", { name: /^Gerenciar modalidades da organização$/i })).toHaveAttribute("href", "/configuracoes/organizacao?aba=modalidades");
    expect(screen.queryByRole("switch")).toBeNull();
    await user.click(boxe);
    expect(screen.getByRole("checkbox", { name: /^Boxe$/i })).toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: /^Judô$/i }));
    expect(screen.getByRole("checkbox", { name: /^Judô$/i })).not.toBeChecked();
    expect(puts).toEqual([[A, "m1", { offered: true }], [A, "m2", { offered: false }]]);
  });

  it("CA8: erro do servidor volta a caixa ao valor anterior e mostra a mensagem", async () => {
    const user = userEvent.setup();
    server.use(listing({ [A]: [item("m1", "Boxe", false)] }), http.put("/api/v1/units/:id/modalities/:mid", () => HttpResponse.json({ code: "BOOM" }, { status: 500 })));
    render(ui(A));
    await user.click(await screen.findByRole("checkbox", { name: /^Boxe$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível alterar Boxe. Nada foi salvo. Tente de novo.");
    expect(screen.getByRole("checkbox", { name: /^Boxe$/i })).not.toBeChecked();
  });

  it("CA9: turma ativa impede desmarcar; a caixa volta e o aviso mostra a turma com os alunos e a orientação", async () => {
    const user = userEvent.setup();
    server.use(
      listing({ [A]: [item("m1", "Muay Thai", true)] }),
      refusal([{ field: "class", message: "Muay Thai Adulto · Noite" }, { field: "classStudents", message: "26" }]),
    );
    render(ui(A));
    await user.click(await screen.findByRole("checkbox", { name: /^Muay Thai$/i }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Muay Thai não pode sair da Tijuca");
    expect(alert).toHaveTextContent("Turma ativa: Muay Thai Adulto · Noite (26 alunos)");
    expect(alert).toHaveTextContent("Desative a turma em Operação › Turmas e tente de novo.");
    expect(screen.getByRole("checkbox", { name: /^Muay Thai$/i })).toBeChecked();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("CA9: singular com 1 aluno, '0 alunos' sem alunos e uma linha por turma", async () => {
    const user = userEvent.setup();
    server.use(
      listing({ [A]: [item("m1", "Judô", true)] }),
      refusal([
        { field: "class", message: "Judô Adulto" },
        { field: "classStudents", message: "1" },
        { field: "class", message: "Judô Kids" },
        { field: "classStudents", message: "0" },
      ]),
    );
    render(ui(A));
    await user.click(await screen.findByRole("checkbox", { name: /^Judô$/i }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Turma ativa: Judô Adulto (1 aluno)");
    expect(alert).toHaveTextContent("Turma ativa: Judô Kids (0 alunos)");
  });

  it("CA8: sem canManage a caixa é só leitura", async () => {
    server.use(listing({ [A]: [item("m1", "Boxe", true)] }, false));
    render(ui(A));
    const boxe = await screen.findByRole("checkbox", { name: /^Boxe$/i });
    expect(boxe).toBeDisabled();
    expect(boxe).toBeChecked();
    expect(screen.getByRole("link", { name: /^Gerenciar modalidades da organização$/i })).toBeInTheDocument();
  });

  it("CA8: trocar a unidade mostra as marcações da unidade escolhida", async () => {
    server.use(listing({ [A]: [item("m1", "Boxe", true)], [B]: [item("m1", "Boxe", false)] }));
    const { rerender } = render(ui(A));
    expect(await screen.findByRole("checkbox", { name: /^Boxe$/i })).toBeChecked();
    rerender(ui(B));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /^Boxe$/i })).not.toBeChecked());
  });

  it("CA12: vazio orienta a ativar modalidades, com link; erro tem 'Tentar de novo'; 403 mostra sem permissão; carregando", async () => {
    const user = userEvent.setup();
    server.use(listing({}));
    const first = render(ui(A));
    expect(screen.getByText("Carregando…")).toBeInTheDocument();
    expect(await screen.findByText("Nenhuma Modalidade Ativa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Ir para Configurações › Modalidades$/i })).toHaveAttribute("href", "/configuracoes/organizacao?aba=modalidades");
    first.unmount();
    queryClient.clear();

    let fail = true;
    server.use(http.get("/api/v1/units/:id/modalities", () => (fail ? new HttpResponse(null, { status: 500 }) : HttpResponse.json({ canManage: true, items: [item("m1", "Boxe", false)] }))));
    render(ui(A));
    fail = true;
    await user.click(await screen.findByRole("button", { name: /^Tentar de Novo$/i }));
    fail = false;
    await user.click(await screen.findByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await screen.findByRole("checkbox", { name: /^Boxe$/i })).toBeInTheDocument();

    server.use(http.get("/api/v1/units/:id/modalities", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    render(ui(B));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA12: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    server.use(listing({ [A]: [item("m1", "Boxe", false), item("m2", "Judô", true)] }));
    const { container } = render(ui(A));
    await screen.findByRole("checkbox", { name: /^Boxe$/i });
    expect(await axeViolations(container)).toEqual([]);
  });
});
