import { pickReason } from "@/test/reason";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { mockPermissions, NO_KEYS } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { PermissionsFrame } from "@/test/PermissionsFrame";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { EndModalityDialog } from "./EndModalityDialog";
import { enrollmentOf, modalityRow } from "./enrollmentFixtures";

let bodies: unknown[];
const onDone = vi.fn();
const onClose = vi.fn();
const preview = (openCharges: unknown[] = []) => http.get("/api/v1/students/s1/modalities/m1/end-preview", () => HttpResponse.json({ openCharges }));
const open = (id: string, due: string) => ({ id, referenceMonth: `${due.slice(0, 7)}-01`, dueOn: due, amountCents: 15000, status: "OVERDUE" });

function setup(post?: () => Response, ...extra: Parameters<typeof server.use>) {
  bodies = [];
  onDone.mockClear();
  onClose.mockClear();
  server.use(
    ...extra,
    preview(),
    http.post("/api/v1/students/s1/modalities/m1/end", async ({ request }) => {
      bodies.push(await request.json());
      return post ? post() : HttpResponse.json(enrollmentOf([modalityRow({ status: "ENDED", endedAt: "2026-02-01T12:00:00Z" })]));
    }),
  );
  return render(
    <ThemeProvider>
      <EndModalityDialog studentId="s1" studentName="Ana Souza" row={modalityRow()} onClose={onClose} onDone={onDone} />
    </ThemeProvider>,
  );
}

describe("janela Encerrar modalidade (RF-MAT-03, CA9, CA10)", () => {
  it("mostra o efeito e o estado vazio das cobranças; confirma só com motivo e envia motivo e observação", async () => {
    const user = userEvent.setup();
    setup();
    expect(await screen.findByText(/Para de gerar cobrança/)).toBeInTheDocument();
    expect(screen.getByText("Resumo")).toBeInTheDocument();
    expect(screen.getByText(/Jiu-Jitsu fica Encerrada hoje, \d{2}\/\d{2}\/\d{4}\./)).toBeInTheDocument();
    expect(screen.getByText("Ana recebe um e-mail avisando o encerramento.")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma Cobrança em Aberto")).toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "Encerrar Modalidade" });
    expect(submit).toBeDisabled();
    await pickReason(user, screen, "FINANCIAL", undefined, /^Motivo$/);
    await user.type(screen.getByLabelText("Observação (Opcional)"), "  Sem tempo  ");
    await user.click(submit);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(bodies).toEqual([{ reason: "FINANCIAL", note: "Sem tempo" }]);
    expect(onClose).toHaveBeenCalled();
  });

  it("CA6: o Resumo diz que a outra modalidade ativa continua Ativa", async () => {
    server.use(preview());
    render(
      <ThemeProvider>
        <EndModalityDialog studentId="s1" studentName="Ana Souza" row={modalityRow()} others={["Muay Thai"]} onClose={onClose} onDone={onDone} />
      </ThemeProvider>,
    );
    expect(await screen.findByText("Muay Thai continua Ativa: Ana segue como aluno Ativo.")).toBeInTheDocument();
  });

  it("RN-ACE-32: sem a liberação de cancelar não há a opção Cancelar e as cobranças ficam mantidas", async () => {
    const user = userEvent.setup();
    bodies = [];
    server.use(
      preview([open("c1", "2026-03-05")]),
      http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("ADMINISTRATOR", NO_KEYS) })),
      http.post("/api/v1/students/s1/modalities/m1/end", async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(enrollmentOf([modalityRow({ status: "ENDED", endedAt: "2026-02-01T12:00:00Z" })]));
      }),
    );
    render(
      <ThemeProvider>
        <PermissionsFrame>
          <EndModalityDialog studentId="s1" studentName="Ana Souza" row={modalityRow()} onClose={onClose} onDone={onDone} />
        </PermissionsFrame>
      </ThemeProvider>,
    );
    expect(await screen.findByRole("cell", { name: "Manter" })).toBeInTheDocument();
    expect(screen.getByText("Para de gerar cobranças. As já geradas ficam mantidas.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("radio")).toBeNull());
    await pickReason(user, screen, "FINANCIAL", undefined, /^Motivo$/);
    await user.click(screen.getByRole("button", { name: "Encerrar Modalidade" }));
    await waitFor(() => expect(bodies).toEqual([{ reason: "FINANCIAL", charges: [{ chargeId: "c1", action: "KEEP" }] }]));
  });

  it("lista as cobranças em aberto quando existirem", async () => {
    setup(undefined, preview([open("c1", "2026-03-05")]));
    expect(await screen.findByText(/Jiu-Jitsu · mar\/2026 · vencida há \d+ dias/)).toBeInTheDocument();
    expect(screen.getByText("R$ 150,00")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "O que Fazer" })).toBeInTheDocument();
  });

  it("CA19: escolhe Cancelar (com motivo) numa cobrança e Manter na outra; o envio leva charges", async () => {
    const user = userEvent.setup();
    setup(undefined, preview([open("c1", "2026-03-05"), open("c2", "2026-04-05")]));
    const groups = await screen.findAllByRole("radiogroup", { name: /Jiu-Jitsu · (mar|abr)\/2026/ });
    expect(groups).toHaveLength(2);
    expect(screen.getAllByRole("radio", { name: "Manter", checked: true })).toHaveLength(2);
    expect(screen.queryByRole("combobox", { name: /Motivo do Cancelamento/ })).toBeNull();
    await pickReason(user, screen, "FINANCIAL", undefined, /^Motivo$/);
    await user.click(within(groups[0]).getByText("Cancelar"));
    expect(screen.getByText(/Mantida: abr\/2026 \(R\$ 150,00\)/)).toBeInTheDocument();
    expect(screen.getByText(/Cancelada: mar\/2026 \(R\$ 150,00\)/)).toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "Encerrar Modalidade" });
    expect(submit).toBeDisabled();
    await pickReason(user, screen, "OTHER", " Mudou de cidade ", /^Motivo do Cancelamento$/);
    expect(submit).toBeEnabled();
    await user.click(submit);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(bodies).toEqual([
      { reason: "FINANCIAL", charges: [{ chargeId: "c1", action: "CANCEL", reason: "OTHER", reasonText: "Mudou de cidade" }, { chargeId: "c2", action: "KEEP" }] },
    ]);
  });

  it("mostra o 400 do servidor no campo e não fecha", async () => {
    const user = userEvent.setup();
    setup(() => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "note", message: "até 500 caracteres" }] }, { status: 400 }));
    await pickReason(user, screen, "CITY_CHANGE", undefined, /^Motivo$/);
    await user.click(screen.getByRole("button", { name: "Encerrar Modalidade" }));
    expect(await screen.findByText("Até 500 caracteres.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("404 na confirmação avisa que a modalidade não existe mais", async () => {
    const user = userEvent.setup();
    setup(() => HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }));
    await pickReason(user, screen, "CITY_CHANGE", undefined, /^Motivo$/);
    await user.click(screen.getByRole("button", { name: "Encerrar Modalidade" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("já foi encerrada");
  });

  it("RN-MAT-18: a cobrança com vencimento depois do pedido aparece já cancelada, sem escolha, e fica fora das decisões", async () => {
    const user = userEvent.setup();
    setup(undefined, preview([{ ...open("c1", "2026-02-05"), afterRequest: false }, { ...open("c2", "2026-03-05"), afterRequest: true }]));
    expect(await screen.findByText(/cobranças que vencem depois dele serão canceladas/i)).toBeInTheDocument();
    expect(screen.getByText(/será cancelada/)).toBeInTheDocument();
    expect(screen.getAllByRole("radio", { name: "Manter" })).toHaveLength(1);
    await pickReason(user, screen, "CITY_CHANGE", undefined, /^Motivo$/);
    await user.click(screen.getByRole("button", { name: "Encerrar Modalidade" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(bodies).toEqual([{ reason: "CITY_CHANGE", charges: [{ chargeId: "c1", action: "KEEP" }] }]);
  });

  it("falha na consulta pede nova tentativa e 403 mostra sem permissão", async () => {
    const user = userEvent.setup();
    setup(undefined, http.get("/api/v1/students/s1/modalities/m1/end-preview", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }), { once: true }));
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByRole("option", { name: "Outro" })).toBeInTheDocument();
  });

  it("sem permissão na consulta mostra o estado próprio", async () => {
    setup(undefined, http.get("/api/v1/students/s1/modalities/m1/end-preview", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup();
    await screen.findByRole("option", { name: "Outro" });
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("Encerrar modalidade no celular (CA1, CA3)", () => {
  afterEach(() => setDeviceNarrow(false));

  it("cada cobrança vira uma linha com select Manter/Cancelar e o botão é vermelho cheio", async () => {
    const user = userEvent.setup();
    setDeviceNarrow(true);
    setup(undefined, preview([open("c1", "2026-03-05")]));
    const select = await screen.findByRole("combobox", { name: /Jiu-Jitsu · mar\/2026/ });
    expect(screen.queryByRole("table")).toBeNull();
    await pickReason(user, screen, "CITY_CHANGE", undefined, /^Motivo$/);
    await user.selectOptions(select, "Cancelar");
    expect(screen.getByRole("combobox", { name: /Motivo do Cancelamento/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Encerrar Modalidade" })).toHaveClass("bg-destructive");
  });
});
