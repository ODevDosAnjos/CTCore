import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import "@/i18n";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { AnnounceLessonDialog, type LessonNotice } from "./AnnounceLessonDialog";
import type { AnnouncementDraft } from "./types";

const templates = {
  CANCELED_CLASS: { title: "Aula Cancelada", body: "A aula de {turma} do dia {data}, às {horario}, foi cancelada." },
  TEACHER_CHANGE: { title: "Troca de Professor", body: "A aula de {turma} terá outro professor em {data}." },
  SCHEDULE_CHANGE: { title: "Mudança de Horário", body: "A aula de {turma} muda para {horario}." },
  NO_CLASS_DAY: { title: "Recesso", body: "Não haverá aula em {periodo}: {motivo}." },
  GENERAL: { title: "Aviso Geral", body: "" },
  EXTRA_CLASS: { title: "Aula Avulsa", body: "Aula extra em {data}, às {horario}." },
};
const notice = (over: Partial<LessonNotice> = {}): LessonNotice => ({
  target: { kind: "CLASS", classId: "c1", name: "Jiu-Jitsu Kids" },
  date: "2026-03-12",
  time: "19:00",
  cancelled: true,
  type: "CANCELED_CLASS",
  ...over,
});

let creates: AnnouncementDraft[];
let previews: AnnouncementDraft[];
const failure = (status: number, code: string) => HttpResponse.json({ code, message: "m", fields: [], traceId: "t" }, { status });

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}
function open(n: LessonNotice | null = notice(), create?: () => Response) {
  creates = [];
  previews = [];
  server.use(
    http.get("/api/v1/announcements/templates", () => HttpResponse.json({ templates })),
    http.post("/api/v1/announcements/preview", async ({ request }) => {
      const draft = (await request.json()) as AnnouncementDraft;
      previews.push(draft);
      return HttpResponse.json({ recipients: 12, portal: 12, email: 10, channels: draft.channels });
    }),
    http.post("/api/v1/announcements", async ({ request }) => {
      creates.push((await request.json()) as AnnouncementDraft);
      return create?.() ?? HttpResponse.json({ id: "n1", status: "SENT", recipients: 12 }, { status: 201 });
    }),
  );
  const onClose = vi.fn();
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/agenda"]}>
        <ToastProvider>
          <AnnounceLessonDialog notice={n} onClose={onClose} />
        </ToastProvider>
        <Where />
      </MemoryRouter>
    </ThemeProvider>,
  );
  return { onClose };
}
const ready = () => screen.findByLabelText("Tipo");
const dialog = () => screen.getByRole("dialog", { name: /^Avisar Turma$/i });

describe("AnnounceLessonDialog", () => {
  it("CA8: aula cancelada abre preenchida, com destino, contador, resumo e nota, sem opção de e-mail; Enviar agora não leva sendAt", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    const d = dialog();
    expect(within(d).getByText("Aberto a partir da aula cancelada de Quinta, 12/03")).toBeInTheDocument();
    expect(within(d).getByLabelText("Tipo")).toHaveValue("CANCELED_CLASS");
    const dest = within(d).getByRole("combobox", { name: /^Turma$/i }); // issue 655 (D5): lista já escolhida, sem troca
    expect(dest).toBeDisabled();
    expect(dest).toHaveValue("c1");
    expect(within(dest).getAllByRole("option").map((o) => o.textContent)).toEqual(["Jiu-Jitsu Kids"]);
    expect(within(d).getByLabelText("Texto")).toHaveValue("A aula de Jiu-Jitsu Kids do dia 12/03/2026, às 19:00, foi cancelada.");
    expect(within(d).getByText("68 / 2.000")).toBeInTheDocument();
    // D6 (issue 1289): a turma já recebeu o e-mail do cancelamento; este aviso fica no portal.
    expect(within(d).queryByRole("checkbox", { name: /Importante/ })).not.toBeInTheDocument();
    expect(within(d).queryByRole("checkbox", { name: /WhatsApp/i })).not.toBeInTheDocument();
    expect(await within(d).findByText("Vai para 12 pessoas, só no portal.")).toBeInTheDocument();
    expect(within(d).getByText("A turma já recebeu o e-mail do cancelamento.")).toBeInTheDocument();
    await user.click(within(d).getByRole("button", { name: /^Enviar Agora$/i }));
    await vi.waitFor(() => expect(creates).toHaveLength(1));
    expect(creates[0]).toMatchObject({ targetKind: "CLASS", classId: "c1", type: "CANCELED_CLASS", title: "Aula Cancelada", channels: ["PORTAL"] });
    expect(creates[0].sendAt).toBeUndefined();
    await vi.waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/operacao/comunicados"));
  });

  describe("agendar (issue 658, CA16)", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-03-10T12:00:00Z"));
    });
    afterEach(() => vi.useRealTimers());

    it("issue 655 CA13, CA15: aviso da aula avulsa com o modelo Aula avulsa, destino Unidade fixo, Voltar e um só confirmar; depois da aula é recusado; o envio leva o tipo e a aula", async () => {
      const user = userEvent.setup();
      open(notice({ cancelled: false, type: "EXTRA_CLASS", target: { kind: "UNIT", unitId: "u1", name: "Unidade Centro" } }));
      await ready();
      const d = dialog();
      expect(within(d).getByLabelText("Tipo")).toHaveValue("EXTRA_CLASS");
      expect(within(d).getByLabelText("Título")).toHaveValue("Aula Avulsa");
      expect(within(d).getByLabelText("Texto")).toHaveValue("Aula extra em 12/03/2026, às 19:00.");
      const dest = within(d).getByRole("combobox", { name: /^Academia$/i });
      expect(dest).toBeDisabled();
      expect(within(dest).getAllByRole("option").map((o) => o.textContent)).toEqual(["Centro"]);
      const footer = () => within(d).getAllByRole("button").map((b) => b.textContent).filter((n) => ["Cancelar", "Agendar", "Enviar Agora", "Voltar", "Confirmar Agendamento"].includes(n ?? ""));
      await user.click(within(d).getByRole("button", { name: /^Agendar$/i }));
      expect(footer()).toEqual(["Voltar", "Confirmar Agendamento"]);
      await user.type(within(d).getByLabelText("Data e Hora do Envio"), "2026-03-12T19:01");
      await user.click(within(d).getByRole("button", { name: /^Confirmar Agendamento$/i }));
      expect(await within(d).findByText("Escolha uma data e hora entre agora e o início da aula.")).toBeInTheDocument();
      expect(creates).toHaveLength(0);
      await user.click(within(d).getAllByRole("button", { name: /^Voltar$/i }).find((b) => b.textContent === "Voltar")!);
      expect(footer()).toEqual(["Cancelar", "Agendar", "Enviar Agora"]);
      await user.click(within(d).getByRole("button", { name: /^Agendar$/i }));
      await user.type(within(d).getByLabelText("Data e Hora do Envio"), "2026-03-12T18:59");
      await user.click(within(d).getByRole("button", { name: /^Confirmar Agendamento$/i }));
      await vi.waitFor(() => expect(creates).toHaveLength(1));
      expect(creates[0]).toMatchObject({ targetKind: "UNIT", unitId: "u1", type: "EXTRA_CLASS", aboutDate: "2026-03-12", aboutTime: "19:00", sendAt: new Date("2026-03-12T18:59").toISOString() });
    });

    it("CA16: Agendar troca o rodapé por Voltar e um só Confirmar agendamento; Voltar desfaz; fora da janela dá erro; o envio leva sendAt, aboutDate e aboutTime", async () => {
      const user = userEvent.setup();
      open();
      await ready();
      const d = dialog();
      const footer = () => within(d).getAllByRole("button").map((b) => b.textContent).filter((n) => ["Cancelar", "Agendar", "Enviar Agora", "Voltar", "Confirmar Agendamento"].includes(n ?? ""));
      expect(footer()).toEqual(["Cancelar", "Agendar", "Enviar Agora"]);
      await user.click(within(d).getByRole("button", { name: /^Agendar$/i }));
      expect(footer()).toEqual(["Voltar", "Confirmar Agendamento"]);
      const confirm = within(d).getByRole("button", { name: /^Confirmar Agendamento$/i });
      expect(confirm).toBeDisabled();
      const field = within(d).getByLabelText("Data e Hora do Envio");
      expect(field).toHaveAttribute("max", "2026-03-12T19:00");
      await user.type(field, "2026-03-12T19:30");
      await user.click(confirm);
      expect(await within(d).findByText("Escolha uma data e hora entre agora e o início da aula.")).toBeInTheDocument();
      expect(creates).toHaveLength(0);
      await user.click(within(d).getAllByRole("button", { name: /^Voltar$/i }).find((b) => b.textContent === "Voltar")!);
      expect(footer()).toEqual(["Cancelar", "Agendar", "Enviar Agora"]);
      expect(within(d).queryByLabelText("Data e Hora do Envio")).toBeNull();
      await user.click(within(d).getByRole("button", { name: /^Agendar$/i }));
      await user.type(within(d).getByLabelText("Data e Hora do Envio"), "2026-03-11T08:30");
      await user.click(within(d).getByRole("button", { name: /^Confirmar Agendamento$/i }));
      await vi.waitFor(() => expect(creates).toHaveLength(1));
      expect(creates[0]).toMatchObject({ sendAt: new Date("2026-03-11T08:30").toISOString(), aboutDate: "2026-03-12", aboutTime: "19:00" });
    });
  });

  it("CA8: trocar o tipo com texto editado pergunta antes de substituir", async () => {
    const user = userEvent.setup();
    open();
    await ready();
    const d = dialog();
    await user.type(within(d).getByLabelText("Título"), "!");
    await user.selectOptions(within(d).getByLabelText("Tipo"), "GENERAL");
    expect(within(d).getByRole("alert")).toHaveTextContent("substitui o título e o texto que você escreveu");
    await user.click(within(d).getByRole("button", { name: /^Manter Meu Texto$/i }));
    expect(within(d).getByLabelText("Título")).toHaveValue("Aula Cancelada!");
    await user.selectOptions(within(d).getByLabelText("Tipo"), "GENERAL");
    await user.click(within(d).getByRole("button", { name: /^Trocar o Texto$/i }));
    expect(within(d).getByLabelText("Título")).toHaveValue("Aviso Geral");
  });

  it("CA9: aula não cancelada, de unidade: sem a nota, com destino Unidade e o e-mail por marcar", async () => {
    const user = userEvent.setup();
    open(notice({ cancelled: false, type: "GENERAL", target: { kind: "UNIT", unitId: "u1", name: "Centro" } }));
    await ready();
    const d = dialog();
    expect(within(d).getByText("Aberto a partir da aula Quinta, 12/03")).toBeInTheDocument();
    const dest = within(d).getByRole("combobox", { name: /^Academia$/i });
    expect(dest).toBeDisabled();
    expect(dest).toHaveValue("u1");
    expect(within(dest).getAllByRole("option").map((o) => o.textContent)).toEqual(["Centro"]);
    expect(within(d).queryByRole("checkbox", { name: /WhatsApp/i })).not.toBeInTheDocument();
    expect(await within(d).findByText("Vai para 12 pessoas, só no portal.")).toBeInTheDocument();
    expect(within(d).queryByText(/já recebeu o e-mail/)).not.toBeInTheDocument();
    await user.click(within(d).getByRole("checkbox", { name: /^Importante: enviar também por e-mail$/ }));
    expect(await within(d).findByText("Vai para 12 pessoas (12 no portal), 10 por e-mail.")).toBeInTheDocument();
    expect(previews[0]).toMatchObject({ targetKind: "UNIT", unitId: "u1" });
  });

  it("CA8: limite diário, 403 e 400 mostram a mensagem da página", async () => {
    const user = userEvent.setup();
    let next = () => failure(409, "ANNOUNCEMENT_DAILY_LIMIT");
    open(notice(), () => next());
    await ready();
    const d = dialog();
    await user.click(within(d).getByRole("button", { name: /^Enviar Agora$/i }));
    expect(await within(d).findByText(/limite de 20 comunicados por dia/)).toBeInTheDocument();
    next = () => failure(403, "FORBIDDEN");
    await user.click(within(d).getByRole("button", { name: /^Enviar Agora$/i }));
    expect(await within(d).findByText("Você não pode enviar comunicado para este destino.")).toBeInTheDocument();
    next = () => failure(400, "VALIDATION");
    await user.click(within(d).getByRole("button", { name: /^Enviar Agora$/i }));
    expect(await within(d).findByText("Confira os dados do comunicado.")).toBeInTheDocument();
  });

  it("CA13: erro nos modelos tem Tentar de novo e 403 mostra sem permissão", async () => {
    const user = userEvent.setup();
    open();
    server.use(http.get("/api/v1/announcements/templates", () => failure(500, "X")));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    server.use(http.get("/api/v1/announcements/templates", () => failure(403, "FORBIDDEN")));
    await user.click(retry);
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([false, true])("CA13: sem violação de acessibilidade (tema escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    open();
    await ready();
    expect(await axeViolations(dialog())).toEqual([]);
  });
});
