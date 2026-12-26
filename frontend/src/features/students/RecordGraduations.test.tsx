import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { RecordGraduations } from "./RecordGraduations";

const blue = { id: "l2", name: "Azul", color: "#0000CD", secondaryColor: null };
const purple = { id: "l3", name: "Roxa", color: "#800080", secondaryColor: null };
const base = { origin: false, hasProof: false, correction: false, corrected: false, reason: null, teacher: { id: "t1", name: "Rui Prof" }, registeredBy: { id: "a1", name: "Carla" }, note: null, createdAt: "2026-09-12T12:00:00Z" };
const timeline = (canCorrect: boolean) => ({
  canCorrect,
  modalities: [
    {
      modality: { id: "m1", name: "Jiu-Jitsu" },
      items: [
        { ...base, id: "g3", level: purple, degree: 0, achievedOn: "2026-09-12", correction: true, reason: { code: "WRONG_DATE", text: null } },
        { ...base, id: "g2", level: blue, degree: 2, achievedOn: "2026-09-10", corrected: true, note: "Exame de setembro" },
        { ...base, id: "g1", level: blue, degree: 0, achievedOn: "2026-03-01", origin: true, hasProof: true, teacher: null },
      ],
    },
  ],
});

function setup(canRegister: boolean, canCorrect = canRegister, reply: () => Response = () => HttpResponse.json(timeline(canCorrect))) {
  queryClient.clear();
  server.use(
    http.get("/api/v1/auth/session", () =>
      HttpResponse.json({ account: { id: "a", email: "x@exemplo.com", name: "Carla" }, links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }], activeLinkId: "l1", twoFactor: { enabled: false, required: false } }),
    ),
    http.get("/api/v1/students/s1/graduations", reply),
    http.get("/api/v1/graduations/context", () =>
      HttpResponse.json({
        studentId: "s1", name: "Davi", birthDate: "2000-01-01", notifyDefault: true,
        modalities: [{ id: "m1", name: "Jiu-Jitsu", today: "2026-12-15", current: { levelId: "l3", degree: 0, achievedOn: "2026-09-12" }, teachers: [],
          levels: [blue, purple].map((l, position) => ({ ...l, position, maxDegree: 4, minAge: null, maxAge: null })) }],
      }),
    ),
  );
  return render(
    <SessionProvider>
      <ToastProvider>
        <RecordGraduations studentId="s1" studentName="Davi Nogueira" canRegister={canRegister} onChanged={() => {}} />
      </ToastProvider>
    </SessionProvider>,
  );
}

describe("aba Graduações da ficha (RF-GRA-02, RF-GRA-04)", () => {
  it("linha do tempo por modalidade com selos; o corrigido fica riscado; axe limpo", async () => {
    const { container } = setup(true);
    const section = await screen.findByRole("region", { name: "Jiu-Jitsu" });
    expect(within(section).getAllByRole("listitem")).toHaveLength(3);
    expect(within(section).getByText("De Origem")).toBeInTheDocument();
    expect(within(section).getByText("Com Comprovante")).toBeInTheDocument();
    expect(within(section).getByText("Correção")).toBeInTheDocument();
    expect(within(section).getByText("Motivo: Data Errada")).toBeInTheDocument();
    expect(within(section).getByText("Corrigido")).toBeInTheDocument();
    expect(within(section).getByText("Exame de setembro")).toBeInTheDocument();
    expect(within(section).getAllByText(/Registrado por Carla/)).toHaveLength(3);
    expect(within(section).getAllByRole("listitem")[1].firstElementChild).toHaveClass("line-through");
    expect(within(section).getAllByRole("button", { name: /^Corrigir a graduação/ })).toHaveLength(2);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("quem registra abre a janela com o aluno preenchido", async () => {
    setup(true);
    const button = await screen.findByRole("button", { name: "Registrar Graduação" });
    await userEvent.setup().click(button);
    expect(await screen.findByText("Davi Nogueira")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("Corrigir abre a janela com o registro errado, pede o motivo e envia a correção", async () => {
    let sent: unknown;
    server.use(http.post("/api/v1/graduations/g3/correction", async ({ request }) => ((sent = await request.json()), HttpResponse.json({ id: "g4" }, { status: 201 }))));
    setup(true);
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole("button", { name: /^Corrigir a graduação/ }))[0]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Registro Errado")).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/Nível/), "l2");
    expect(within(dialog).getByRole("button", { name: "Corrigir" })).toBeDisabled();
    await user.selectOptions(within(dialog).getByLabelText(/Motivo/), "WRONG_LEVEL_OR_DEGREE");
    await user.click(within(dialog).getByRole("button", { name: "Corrigir" }));
    expect(await screen.findByText("Graduação corrigida.")).toBeInTheDocument();
    expect(sent).toMatchObject({ levelId: "l2", degree: 0, achievedOn: "2026-09-12", reason: "WRONG_LEVEL_OR_DEGREE" });
  });

  it("erro do servidor na correção aparece na janela e ela segue aberta", async () => {
    server.use(http.post("/api/v1/graduations/g3/correction", () => HttpResponse.json({ code: "CONFLICT", message: "x" }, { status: 409 })));
    setup(true);
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole("button", { name: /^Corrigir a graduação/ }))[0]);
    const dialog = await screen.findByRole("dialog");
    await user.selectOptions(within(dialog).getByLabelText(/Nível/), "l2");
    await user.selectOptions(within(dialog).getByLabelText(/Motivo/), "WRONG_DATE");
    await user.click(within(dialog).getByRole("button", { name: "Corrigir" }));
    expect(await within(dialog).findByText("Esta graduação já foi corrigida. Atualize a tela.")).toBeInTheDocument();
  });

  it("só consulta: sem permissão de registrar ou corrigir não há botões", async () => {
    setup(false);
    await screen.findByRole("region", { name: "Jiu-Jitsu" });
    expect(screen.queryByRole("button", { name: "Registrar Graduação" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Corrigir/ })).toBeNull();
  });

  it("estado vazio", async () => {
    setup(false, false, () => HttpResponse.json({ canCorrect: false, modalities: [{ modality: { id: "m1", name: "Jiu-Jitsu" }, items: [] }] }));
    expect(await screen.findByText("Nenhuma Graduação Registrada")).toBeInTheDocument();
  });

  it("erro mostra tentar de novo; 403 mostra sem permissão", async () => {
    const { unmount } = setup(false, false, () => HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 }));
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    unmount();
    setup(false, false, () => HttpResponse.json({ code: "FORBIDDEN", message: "x" }, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });
});
