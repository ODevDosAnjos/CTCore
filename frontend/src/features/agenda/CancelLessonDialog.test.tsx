import { pickReason } from "@/test/reason";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { CancelLessonDialog } from "./CancelLessonDialog";
import { lessonFixture } from "./lessonFixture";
import type { LessonDetail } from "./useLesson";

let sent: unknown[] = [];
function open(lesson: LessonDetail = lessonFixture(), status = 200) {
  sent = [];
  server.use(
    http.post("/api/v1/agenda/lessons/:id/cancel", async ({ request }) => {
      sent.push(await request.json());
      return status === 200 ? HttpResponse.json(lesson) : HttpResponse.json({ code: "X", fields: [] }, { status });
    }),
  );
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<CancelLessonDialog lesson={lesson} onClose={onClose} onSaved={onSaved} />);
  return { onClose, onSaved, dialog: screen.getByRole("dialog", { name: "Cancelar Aula" }) };
}

describe("CancelLessonDialog", () => {
  it("CA1: resumo de uma linha, quatro motivos e botão de cancelar; sem motivo mostra o erro e não chama o servidor", async () => {
    const user = userEvent.setup();
    const { dialog } = open();
    expect(within(dialog).getByText("Jiu-Jitsu Kids · Terça, 10/03/2026 · 19:00–20:00 · Ana Souza · 14 alunos")).toBeInTheDocument();
    for (const m of ["Professor Indisponível", "Feriado", "Evento na Academia", "Outro"]) expect(within(dialog).getByRole("option", { name: m })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancelar aula" }));
    expect(await within(dialog).findByText("Escolha o motivo.")).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it("CA17 (#1182): aula sem professor mostra Professor a Definir no resumo", () => {
    const { dialog } = open(lessonFixture({ teacher: null }));
    expect(within(dialog).getByText("Jiu-Jitsu Kids · Terça, 10/03/2026 · 19:00–20:00 · Professor a Definir · 14 alunos")).toBeInTheDocument();
  });

  it("CA1: Outro pede o motivo escrito; com motivo válido chama o servidor, fecha e avisa o painel", async () => {
    const user = userEvent.setup();
    const { dialog, onClose, onSaved } = open();
    expect(within(dialog).queryByLabelText(/Descreva o Motivo/)).toBeNull();
    await pickReason(user, within(dialog), "OTHER");
    await user.click(within(dialog).getByRole("button", { name: "Cancelar aula" }));
    expect(await within(dialog).findByText("Descreva o motivo em 3 a 200 caracteres.")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Descreva o Motivo/), "Chuva forte");
    await user.click(within(dialog).getByRole("button", { name: "Cancelar aula" }));
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    expect(sent).toEqual([{ reason: "OTHER", reasonText: "Chuva forte" }]);
  });

  it("CA2: com experimental mostra o aviso, sem as opções futuras (RNF-57)", () => {
    const { dialog } = open(lessonFixture({ trialClasses: 1 }));
    expect(within(dialog).getByText("Esta aula tem 1 aula experimental marcada. Decida antes de cancelar.")).toBeInTheDocument();
    for (const n of ["Reagendar", "Cancelar experimental", "Reagendar para"]) expect(within(dialog).queryByRole("button", { name: n })).toBeNull();
  });

  it("CA2: sem experimental o aviso não aparece", () => {
    const { dialog } = open();
    expect(within(dialog).queryByText(/aula experimental marcada/)).toBeNull();
  });

  it("#1183 CA8: não há escolha de canal; a janela diz que o e-mail sai sozinho e o pedido leva só o motivo", async () => {
    const user = userEvent.setup();
    const { dialog } = open();
    expect(within(dialog).queryByText("Avisar por")).toBeNull();
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    expect(within(dialog).getByText("Os alunos da turma e os responsáveis recebem um e-mail avisando do cancelamento.")).toBeInTheDocument();
    await pickReason(user, within(dialog), "HOLIDAY");
    await user.click(within(dialog).getByRole("button", { name: "Cancelar aula" }));
    await vi.waitFor(() => expect(sent).toEqual([{ reason: "HOLIDAY" }]));
  });

  it("#1183 CA8: no Evento, o texto fala da turma que o vê ou da unidade", () => {
    const { dialog } = open(lessonFixture({ class: null, visibilityClass: null }));
    expect(within(dialog).getByText("Os alunos da academia e os responsáveis recebem um e-mail avisando do cancelamento.")).toBeInTheDocument();
  });

  it("CA4: não há canal WhatsApp na janela (RNF-42)", () => {
    const { dialog } = open();
    expect(within(dialog).queryByRole("checkbox", { name: /WhatsApp/ })).toBeNull();
  });

  it("CA1: 409 aparece na janela e ela fica aberta; Voltar fecha", async () => {
    const user = userEvent.setup();
    const { dialog, onClose, onSaved } = open(lessonFixture(), 409);
    await pickReason(user, within(dialog), "HOLIDAY");
    await user.click(within(dialog).getByRole("button", { name: "Cancelar aula" }));
    expect(await within(dialog).findByText(/já concluída ou cancelada/)).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    await user.click(within(dialog).getAllByRole("button", { name: "Voltar" }).at(-1)!);
    expect(onClose).toHaveBeenCalled();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA13: sem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    open(lessonFixture({ trialClasses: 2 }));
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
