import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { pickReason } from "@/test/reason";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { RegisterGraduationDialog } from "./RegisterGraduationDialog";

const level = (id: string, name: string, position: number, minAge: number | null = null) => ({ id, name, color: "#0000CD", secondaryColor: null, position, maxDegree: 4, minAge, maxAge: null });
const jiu = (over: Record<string, unknown> = {}) => ({
  id: "m1",
  name: "Jiu-Jitsu",
  today: "2026-10-09",
  current: { levelId: "azul", degree: 1, achievedOn: "2026-01-10" },
  levels: [level("branca", "Branca", 0), level("azul", "Azul", 1), level("roxa", "Roxa", 2, 40)],
  teachers: [{ id: "t1", name: "Professora Sintética" }],
  ...over,
});
const context = (modalities: unknown[] = [jiu()], notifyDefault = true) => ({ studentId: "s1", name: "Davi Nogueira", birthDate: "2000-05-02", notifyDefault, modalities });

let posts: Record<string, unknown>[] = [];
const done = vi.fn();

function setup({ data = context() as unknown, status = 200, fixed = true, post = () => HttpResponse.json({ id: "g9" }, { status: 201 }) as Response } = {}) {
  queryClient.clear();
  posts = [];
  done.mockClear();
  server.use(
    http.get("/api/v1/auth/session", () =>
      HttpResponse.json({ account: { id: "a", email: "x@exemplo.com", name: "Carla Mendes" }, links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }], activeLinkId: "l1", twoFactor: { enabled: false, required: false } }),
    ),
    http.get("/api/v1/students", () => HttpResponse.json({ items: [{ id: "s1", name: "Davi Nogueira", photoUrl: null }], page: 1, size: 25, total: 1, counts: {} })),
    http.get("/api/v1/graduations/context", async () => {
      if (status === 0) await delay("infinite");
      return status === 200 ? HttpResponse.json(data as object) : new HttpResponse(null, { status });
    }),
    http.post("/api/v1/graduations", async ({ request }) => {
      posts.push((await request.json()) as Record<string, unknown>);
      return post();
    }),
  );
  return render(
    <ThemeProvider>
      <SessionProvider>
        <ToastProvider>
          <RegisterGraduationDialog fixed={fixed ? { id: "s1", name: "Davi Nogueira" } : undefined} onClose={() => {}} onDone={done} />
        </ToastProvider>
      </SessionProvider>
    </ThemeProvider>,
  );
}

const user = () => userEvent.setup();
const pick = async (label: RegExp, option: string) => user().selectOptions(await screen.findByLabelText(label), option);
const up = () => user().click(screen.getByRole("button", { name: /aumentar grau/i }));
const submit = () => screen.getByRole("button", { name: "Registrar" });

describe("Registrar graduação (RF-GRA-02)", () => {
  it("aluno fixo, modalidade única já escolhida; grava o grau seguinte sem motivo, com o aviso ligado", async () => {
    setup();
    expect(await screen.findByLabelText(/^Modalidade/)).toHaveValue("m1");
    expect(screen.getByLabelText(/Data da Graduação/)).toHaveValue("2026-10-09");
    expect(screen.getByRole("checkbox", { name: "Avisar o Aluno" })).toBeChecked();
    expect(submit()).toBeDisabled();
    await pick(/^Nível/, "azul");
    await up();
    expect(submit()).toBeDisabled(); // ainda no 1º grau, que o aluno já tem
    expect(screen.getByText(/já tem este grau/)).toBeInTheDocument();
    await up();
    await pick(/Professor que Graduou/, "t1");
    expect(screen.queryByText(/Confirmar\?/)).toBeNull();
    await user().click(submit());
    expect(await screen.findByText("Graduação registrada.")).toBeInTheDocument();
    expect(posts).toEqual([{ studentId: "s1", modalityId: "m1", levelId: "azul", degree: 2, achievedOn: "2026-10-09", teacherId: "t1", note: null, notify: true }]);
    expect(done).toHaveBeenCalled();
  });

  it("CA3, CA5, CA10: pular etapa avisa e exige motivo; idade fora da faixa só avisa; chave desligada vem desmarcada", async () => {
    setup({ data: context([jiu()], false) });
    expect(await screen.findByRole("checkbox", { name: "Avisar o Aluno" })).not.toBeChecked();
    await pick(/^Nível/, "roxa");
    await pick(/Professor que Graduou/, "t1");
    expect(screen.getByText("Isso pula etapas. Azul · 1 grau direto para Roxa. Confirmar?")).toBeInTheDocument();
    expect(screen.getByText(/Idade fora da faixa do nível Roxa/)).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    await pickReason(user(), screen, "COMPETITION_RESULT");
    await user().click(submit());
    await screen.findByText("Graduação registrada.");
    expect(posts[0]).toMatchObject({ levelId: "roxa", degree: 0, reason: "COMPETITION_RESULT", notify: false });
  });

  it("voltar de nível tem o próprio aviso", async () => {
    setup();
    await pick(/^Nível/, "branca");
    expect(screen.getByText(/volta a um nível anterior: Azul · 1 grau para Branca/)).toBeInTheDocument();
  });

  it("CA2: data futura ou anterior à atual avisa no campo na hora e não envia", async () => {
    setup();
    await pick(/^Nível/, "roxa");
    await pick(/Professor que Graduou/, "t1");
    await pickReason(user(), screen, "COMPETITION_RESULT");
    const date = screen.getByLabelText(/Data da Graduação/);
    for (const [value, message] of [["2026-10-10", "A data não pode ser futura."], ["2026-01-09", "A data não pode ser anterior à da graduação atual."]]) {
      fireEvent.change(date, { target: { value } });
      expect(screen.getByText(message)).toBeInTheDocument();
      expect(submit()).toBeDisabled();
    }
    fireEvent.change(date, { target: { value: "2026-01-10" } });
    expect(submit()).toBeEnabled();
  });

  it("CA6: sem professor na modalidade avisa e não envia; CA7: sem modalidade elegível diz por quê", async () => {
    const { unmount } = setup({ data: context([jiu({ teachers: [] })]) });
    expect(await screen.findByText(/Cadastre um professor nesta modalidade/)).toBeInTheDocument();
    await pick(/^Nível/, "azul");
    await up();
    await up();
    expect(submit()).toBeDisabled();
    unmount();
    setup({ data: context([]) });
    expect(await screen.findByText("Este aluno não tem modalidade ativa com graduação.")).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });

  it("CA11: erro do servidor aparece no campo e a janela continua aberta", async () => {
    setup({ post: () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "achievedOn", message: "a data não pode ser futura" }] }, { status: 400 }) });
    await pick(/^Nível/, "azul");
    await up();
    await up();
    await pick(/Professor que Graduou/, "t1");
    await user().click(submit());
    expect(await screen.findByText("A data não pode ser futura.")).toBeInTheDocument();
    expect(done).not.toHaveBeenCalled();
  });

  it("CA11: sem aluno, busca pelo nome e carrega o contexto", async () => {
    setup({ fixed: false, data: context([jiu(), jiu({ id: "m2", name: "Judô" })]) });
    await user().type(await screen.findByRole("searchbox"), "Davi");
    await user().click(await screen.findByRole("button", { name: /Davi Nogueira/ }));
    expect(await screen.findByLabelText(/^Modalidade/)).toHaveValue("");
    await pick(/^Modalidade/, "m2");
    expect(screen.getByLabelText(/^Nível/)).toBeInTheDocument();
  });

  it("quatro estados: carregando, sem permissão, erro com nova tentativa e pronto sem violações de axe nos dois temas", async () => {
    let view = setup({ status: 0 });
    expect(await screen.findByText("Carregando…")).toBeInTheDocument();
    view.unmount();
    view = setup({ status: 403 });
    expect(await screen.findByText(/você não tem acesso/i)).toBeInTheDocument();
    view.unmount();
    view = setup({ status: 500 });
    expect(await screen.findByRole("button", { name: /tentar de novo/i })).toBeInTheDocument();
    view.unmount();
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      view = setup();
      await screen.findByLabelText(/^Modalidade/);
      expect(await axeViolations(within(document.body).getByRole("dialog"))).toEqual([]);
      view.unmount();
    }
  });
});
