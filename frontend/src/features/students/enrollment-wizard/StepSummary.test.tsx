import { pickReason } from "@/test/reason";
import { reasonValid } from "@/features/reasons/reasons";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { ApiError } from "@/lib/api";
import type { StudentDetail } from "../types";
import { buildRequest, newModality } from "./request";
import { StepSummary } from "./StepSummary";
import type { ConclusionRequest, Training, UnitDraft } from "./types";

const UNIT = "00000000-0000-0000-0000-000000000021";
const MODALITY = "00000000-0000-0000-0000-000000000103";
const CLASS = "00000000-0000-0000-0000-000000000301";
const clean = (s: string | null) => (s ?? "").replace(/\s/g, " ");

const draft = {
  ...newModality(),
  unitId: UNIT,
  modalityId: MODALITY,
  primaryClassId: CLASS,
  planId: "p",
  benefit: { on: true, type: "PERCENT" as const, percent: "10", amount: null, reason: { code: "OTHER", text: "irmão" }, validUntil: "" },
};
const detail = {
  birthDate: "2016-05-22",
  street: "Rua Uruguai",
  number: "410",
  complement: "casa 2",
  district: "Tijuca",
  guardians: [{ guardianId: "g", name: "Juliana Andrade", email: "j@x.example", phone: "21996407788", financial: true, access: "ACTIVE", emailProblem: false }],
} as unknown as StudentDetail;

const nowForecast = (totalCents = 21500, count = 2) => ({ count, totalCents, charges: [] });

function stub({ fee = 8000, preview }: { fee?: number; preview?: (body: ConclusionRequest) => Response } = {}) {
  server.use(
    http.get(`/api/v1/units/${UNIT}`, () => HttpResponse.json({ id: UNIT, name: "Tijuca", settings: { enrollmentFeeEnabled: fee > 0, enrollmentFeeCents: fee } })),
    http.get(`/api/v1/units/${UNIT}/modalities`, () => HttpResponse.json({ canManage: true, items: [{ id: MODALITY, name: "Jiu-Jitsu", offered: true }] })),
    http.get("/api/v1/classes", () => HttpResponse.json({ items: [{ id: CLASS, name: "Jiu-Jitsu Kids", schedule: [{ weekday: 2, startsAt: "17:00", endsAt: "18:00" }, { weekday: 4, startsAt: "17:00", endsAt: "18:00" }] }] })),
    http.post("/api/v1/students/:id/enrollment/preview", async ({ request }) => {
      const body = (await request.json()) as ConclusionRequest;
      if (preview) return preview(body);
      const exempt = Boolean(body.units[0]?.feeExempt);
      return HttpResponse.json({
        modalities: [{ unitId: UNIT, modalityId: MODALITY, planId: "p", planName: "Kids 2x", planCents: 15000, discountCents: 1500, monthlyCents: 13500, firstCents: 13500, proratedDays: 0, nextDueOn: "2026-11-10" }],
        units: [{ unitId: UNIT, unitName: "Tijuca", dueDay: 10, firstDueOn: "2026-10-08", toleranceDays: 5, feeCents: exempt ? 0 : fee, feeExempt: exempt, feeExemptReason: exempt ? "OTHER" : null, feeExemptReasonText: exempt ? "bolsa" : null, firstChargeCents: exempt ? 13500 : 13500 + fee, secondDueOn: "2026-11-10", secondChargeCents: 13500 }],
        openDebt: { count: 1, totalCents: 25000 },
        forecast: nowForecast(),
      });
    }),
  );
}

const onPayNow = vi.fn();
const onEditStudent = vi.fn();
const onEditModalities = vi.fn();
const onInvalid = vi.fn<(e: ApiError) => void>();
const onAgePending = vi.fn();
const onForecast = vi.fn();
const TODAY = "2026-10-08";
function Host({
  studentDetail = detail,
  initial = { feeExempt: false, feeExemptReason: { code: "", text: "" } },
  mark = { on: false, date: "" },
  keptDay,
}: {
  studentDetail?: StudentDetail;
  initial?: UnitDraft;
  mark?: Training;
  keptDay?: number;
}) {
  const [drafts, setDrafts] = useState<Record<string, UnitDraft>>({ [UNIT]: initial });
  const [training, setTraining] = useState(mark);
  const [modality, setModality] = useState(draft);
  const d = drafts[UNIT];
  return (
    <ThemeProvider>
      <StepSummary
        studentId="s1"
        name="Theo Andrade"
        detail={studentDetail}
        request={buildRequest([modality], drafts, training)}
        modalities={[modality]}
        unitIds={[UNIT]}
        drafts={drafts}
        ready={training.on ? training.date !== "" : !d.feeExempt || reasonValid(d.feeExemptReason)}
        training={training}
        today={TODAY}
        keptDay={keptDay}
        onTraining={setTraining}
        onForecast={onForecast}
        errors={{}}
        payNow={false}
        onPayNow={onPayNow}
        onUnitChange={(_, next) => setDrafts({ [UNIT]: next })}
        onInvalid={onInvalid}
        onAgeConfirm={(_, ageConfirmations) => setModality((m) => ({ ...m, ageConfirmations }))}
        onAgePending={onAgePending}
        onEditStudent={onEditStudent}
        onEditModalities={onEditModalities}
      />
    </ThemeProvider>
  );
}

describe("Resumo com a primeira cobrança, a isenção e a segunda data (RF-MAT-01, item 659)", () => {
  beforeEach(() => {
    onPayNow.mockReset();
    onInvalid.mockReset();
  });

  it("issue 1292: aluno sem endereço não tem o cartão Endereço no resumo", async () => {
    stub();
    render(<Host studentDetail={{ ...detail, street: null, number: null, complement: null, district: null } as unknown as StudentDetail} />);
    expect(await screen.findByRole("heading", { name: "Termo de Matrícula" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Endereço" })).toBeNull();
    expect(screen.queryByText(/null|^, /)).toBeNull();
  });

  it("CA15: cartões com dados reais, primeira cobrança com a taxa, segunda data, termo e sem valores por meio", async () => {
    stub();
    render(<Host />);
    expect(await screen.findByRole("heading", { name: "Termo de Matrícula" })).toBeInTheDocument();
    const student = within(screen.getByRole("region", { name: "Aluno" }));
    expect(student.getByText("Theo Andrade")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Endereço" })).getByText("Rua Uruguai, 410, casa 2 · Tijuca")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Responsáveis" })).getByText("Juliana Andrade · (21) 99640-7788")).toBeInTheDocument();
    const modality = within(screen.getByRole("region", { name: "Modalidade" }));
    expect(await modality.findByText("Jiu-Jitsu Kids")).toBeInTheDocument();
    expect(modality.getByText("10% · motivo: irmão")).toBeInTheDocument();
    expect(await screen.findByText("Jiu-Jitsu · out/2026 (primeiro mês)")).toBeInTheDocument();
    expect(clean(screen.getByRole("row", { name: /Total/ }).textContent)).toContain("R$ 215,00");
    expect(screen.getByText("Vence todo dia 10.")).toBeInTheDocument();
    expect(clean(screen.getByText(/^Vence em 10\/11\/2026/).textContent)).toBe("Vence em 10/11/2026, no valor de R$ 135,00.");
    expect(screen.queryByRole("columnheader", { name: "Por meio, com a taxa" })).toBeNull();
    expect(screen.queryByText(/^Pix /)).toBeNull();
    expect(screen.queryByText("Dia de Vencimento")).toBeNull();
    expect(screen.getByText(/Juliana aceita o termo no primeiro acesso ao portal/)).toBeInTheDocument();
    expect(screen.getByText("Débito anterior: 1 cobrança em aberto, R$ 250,00")).toBeInTheDocument();
  });

  it("#1269: modalidade a mais cobra só os dias até o vencimento do aluno; sem nada a cobrar, diz a próxima data", async () => {
    const answer = (firstCents: number, proratedDays: number) => () =>
      HttpResponse.json({
        modalities: [{ unitId: UNIT, modalityId: MODALITY, planId: "p", planName: "Kids 2x", planCents: 16000, discountCents: 0, monthlyCents: 16000, firstCents, proratedDays, nextDueOn: "2026-10-12" }],
        units: [{ unitId: UNIT, unitName: "Tijuca", dueDay: 12, firstDueOn: "2026-10-05", toleranceDays: 5, feeCents: 0, feeExempt: false, feeExemptReason: null, feeExemptReasonText: null, firstChargeCents: firstCents, secondDueOn: "2026-10-12", secondChargeCents: 16000 }],
        openDebt: { count: 0, totalCents: 0 },
        forecast: nowForecast(),
      });
    stub({ preview: answer(3733, 7) });
    const first = render(<Host />);
    expect(await screen.findByText("Jiu-Jitsu · 7 dias, até 12/10")).toBeInTheDocument();
    expect(screen.getByText("Vence todo dia 12.")).toBeInTheDocument();
    expect(clean(screen.getByRole("row", { name: /Total/ }).textContent)).toContain("R$ 37,33");
    first.unmount();
    stub({ preview: answer(0, 0) });
    render(<Host />);
    expect(await screen.findByText("Nada a pagar agora. A próxima mensalidade vence em 12/10/2026.")).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Total/ })).toBeNull();
  });

  it("#1179 CA15: sem mensalidade no mês da segunda (bolsa de 100%), o cartão Segunda Cobrança não aparece; com ela, aparece", async () => {
    const answer = (secondChargeCents: number) => () =>
      HttpResponse.json({
        modalities: [{ unitId: UNIT, modalityId: MODALITY, planId: "p", planName: "Kids 2x", planCents: 15000, discountCents: 15000, monthlyCents: 0, firstCents: 0, proratedDays: 0, nextDueOn: "2026-11-10" }],
        units: [{ unitId: UNIT, unitName: "Tijuca", dueDay: 10, firstDueOn: "2026-10-08", toleranceDays: 5, feeCents: 0, feeExempt: false, feeExemptReason: null, feeExemptReasonText: null, firstChargeCents: 0, secondDueOn: "2026-11-10", secondChargeCents }],
        openDebt: { count: 0, totalCents: 0 },
        forecast: nowForecast(),
      });
    stub({ preview: answer(0) });
    const first = render(<Host />);
    expect(await screen.findByRole("heading", { name: "Primeira Cobrança" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Segunda Cobrança" })).toBeNull();
    expect(screen.queryByText(/Vence em 10\/11\/2026/)).toBeNull();
    first.unmount();
    stub({ preview: answer(15000) }); // a bolsa acaba antes do mês da segunda
    render(<Host />);
    expect(await screen.findByRole("heading", { name: "Segunda Cobrança" })).toBeInTheDocument();
    expect(screen.getByText(/Vence em 10\/11\/2026/)).toBeInTheDocument();
  });

  it("CA15: a isenção com motivo da lista zera a taxa na prévia", async () => {
    stub();
    const user = userEvent.setup();
    render(<Host />);
    await screen.findByText("Jiu-Jitsu · out/2026 (primeiro mês)");
    await user.click(screen.getByRole("switch", { name: "Isentar a Taxa de Matrícula" }));
    await pickReason(user, screen, "OTHER", "bolsa", /Motivo da Isenção/);
    expect(await screen.findByText("Isenta")).toBeInTheDocument();
    await waitFor(() => expect(clean(screen.getByRole("row", { name: /Total/ }).textContent)).toContain("R$ 135,00"));
  });

  it("CA16: Resumo montado de novo com a isenção ligada e o motivo vazio mostra a cobrança e a isenção para completar", async () => {
    const asked: ConclusionRequest[] = [];
    stub();
    server.use(
      http.post("/api/v1/students/:id/enrollment/preview", async ({ request }) => {
        const body = (await request.json()) as ConclusionRequest;
        asked.push(body);
        const exempt = Boolean(body.units[0]?.feeExempt);
        return HttpResponse.json({
          modalities: [{ unitId: UNIT, modalityId: MODALITY, planId: "p", planName: "Kids 2x", planCents: 15000, discountCents: 1500, monthlyCents: 13500, firstCents: 13500, proratedDays: 0, nextDueOn: "2026-11-10" }],
          units: [{ unitId: UNIT, unitName: "Tijuca", dueDay: 10, firstDueOn: "2026-10-08", toleranceDays: 5, feeCents: exempt ? 0 : 8000, feeExempt: exempt, feeExemptReason: exempt ? "OTHER" : null, feeExemptReasonText: exempt ? "bolsa" : null, firstChargeCents: exempt ? 13500 : 21500, secondDueOn: "2026-11-10", secondChargeCents: 13500 }],
          openDebt: { count: 0, totalCents: 0 },
        forecast: nowForecast(),
        });
      }),
    );
    const user = userEvent.setup();
    render(<Host initial={{ feeExempt: true, feeExemptReason: { code: "", text: "" } }} />);
    expect(await screen.findByText("Jiu-Jitsu · out/2026 (primeiro mês)")).toBeInTheDocument();
    expect(asked[0].units[0].feeExempt).toBeUndefined();
    expect(screen.getByRole("switch", { name: "Isentar a Taxa de Matrícula" })).toBeChecked();
    await pickReason(user, screen, "OTHER", "bolsa", /Motivo da Isenção/);
    expect(await screen.findByText("Isenta")).toBeInTheDocument();
  });

  it("CA15: unidade sem taxa não mostra a isenção nem a linha da taxa", async () => {
    stub({ fee: 0 });
    render(<Host />);
    await screen.findByText("Jiu-Jitsu · out/2026 (primeiro mês)");
    expect(screen.queryByRole("switch", { name: "Isentar a Taxa de Matrícula" })).toBeNull();
    expect(screen.queryByText("Taxa de Matrícula")).toBeNull();
  });

  it("CA14: cada bloco tem Alterar, que leva à etapa dele", async () => {
    stub();
    const user = userEvent.setup();
    render(<Host />);
    await screen.findByRole("heading", { name: "Termo de Matrícula" });
    for (const name of ["Aluno", "Responsáveis", "Endereço"]) await user.click(within(screen.getByRole("region", { name })).getByRole("button", { name: "Alterar" }));
    expect(onEditStudent).toHaveBeenCalledTimes(3);
    await user.click(within(screen.getByRole("region", { name: "Modalidade" })).getByRole("button", { name: "Alterar" }));
    expect(onEditModalities).toHaveBeenCalledTimes(1);
  });

  it("o bloco Pagamento grava só a intenção", async () => {
    stub();
    render(<Host />);
    await screen.findByRole("heading", { name: "Termo de Matrícula" });
    expect(screen.getByRole("radio", { name: /^Responsável paga pelo portal/i })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: /^Registrar pagamento agora/i }));
    expect(onPayNow).toHaveBeenCalledWith(true);
  });

  it("recusa 422 fora da isenção avisa o assistente; falha de rede mostra Tentar de novo", async () => {
    stub({ preview: () => HttpResponse.json({ code: "UNPROCESSABLE", message: "x", fields: [{ field: "modalities[0].primaryClassId", message: "turma inativa ou de outra modalidade" }] }, { status: 422 }) as unknown as Response });
    const { unmount } = render(<Host />);
    await vi.waitFor(() => expect(onInvalid).toHaveBeenCalled());
    expect(onInvalid.mock.calls[0][0].fields[0].field).toBe("primaryClassId");
    unmount();
    server.use(http.post("/api/v1/students/:id/enrollment/preview", () => HttpResponse.error()));
    render(<Host studentDetail={undefined as unknown as StudentDetail} />);
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it("#1281: turma fora da faixa etária na prévia pede a confirmação, que vai no pedido seguinte", async () => {
    onAgePending.mockReset();
    const warning = { classId: CLASS, studentAge: 10, minAge: 13, maxAge: 17 };
    const bodies: ConclusionRequest[] = [];
    stub({
      preview: (body) => {
        bodies.push(body);
        return HttpResponse.json({
          modalities: [{ unitId: UNIT, modalityId: MODALITY, planId: "p", planName: "Kids 2x", planCents: 15000, discountCents: 0, monthlyCents: 15000, firstCents: 15000, proratedDays: 0, nextDueOn: "2026-11-10" }],
          units: [{ unitId: UNIT, unitName: "Tijuca", dueDay: 10, firstDueOn: "2026-10-08", toleranceDays: 5, feeCents: 0, feeExempt: false, feeExemptReason: null, feeExemptReasonText: null, firstChargeCents: 15000, secondDueOn: "2026-11-10", secondChargeCents: 15000 }],
          openDebt: { count: 0, totalCents: 0 },
        forecast: nowForecast(),
          ageWarnings: [warning],
        }) as unknown as Response;
      },
    });
    const user = userEvent.setup();
    render(<Host />);
    expect(await screen.findByText("Fora da faixa etária da turma: 10 anos, faixa 13 a 17")).toBeInTheDocument();
    await waitFor(() => expect(onAgePending).toHaveBeenLastCalledWith(true));
    const accept = screen.getByRole("checkbox", { name: "Confirmo a entrada fora da faixa etária" });
    await user.click(accept);
    expect(accept).toBeChecked();
    await waitFor(() => expect(onAgePending).toHaveBeenLastCalledWith(false));
    await waitFor(() => expect(bodies.at(-1)!.modalities[0].ageConfirmations).toEqual([warning]));
    await user.click(accept);
    await waitFor(() => expect(onAgePending).toHaveBeenLastCalledWith(true));
  });

  it("RN-MAT-26: com \"Já treina aqui\" somem a primeira cobrança e a taxa; aparece a primeira mensalidade, quando nasce e o total", async () => {
    const asked: ConclusionRequest[] = [];
    const forecast = { count: 1, totalCents: 27733, charges: [{ type: "MONTHLY", unitId: UNIT, modalityId: MODALITY, dueOn: "2026-11-12", bornOn: "2026-11-02", proratedDays: 22, amountCents: 27733 }] };
    stub({
      preview: (body) => {
        asked.push(body);
        const marked = Boolean(body.alreadyTraining);
        return HttpResponse.json({
          modalities: [{ unitId: UNIT, modalityId: MODALITY, planId: "p", planName: "Kids 2x", planCents: 16000, discountCents: 0, monthlyCents: 16000, firstCents: marked ? 0 : 16000, proratedDays: 0, nextDueOn: "2026-11-12" }],
          units: [{ unitId: UNIT, unitName: "Tijuca", dueDay: 12, firstDueOn: TODAY, toleranceDays: 5, feeCents: marked ? 0 : 8000, feeExempt: false, feeExemptReason: null, feeExemptReasonText: null, firstChargeCents: marked ? 0 : 24000, secondDueOn: "2026-11-12", secondChargeCents: 16000 }],
          openDebt: { count: 0, totalCents: 0 },
          ageWarnings: [],
          forecast: marked ? forecast : nowForecast(24000),
        }) as unknown as Response;
      },
    });
    onForecast.mockReset();
    const user = userEvent.setup();
    render(<Host initial={{ feeExempt: true, feeExemptReason: { code: "OTHER", text: "bolsa" } }} />);
    await screen.findByText("Jiu-Jitsu · out/2026 (primeiro mês)");
    expect(clean(screen.getByText(/^Vai nascer|^Vão nascer/).textContent)).toBe("Vão nascer 2 cobranças agora, total R$ 240,00.");

    await user.click(screen.getByRole("switch", { name: "Já Treina Aqui" }));
    expect(screen.getByText("Informe o próximo vencimento para ver o que vai nascer.")).toBeInTheDocument();
    expect(screen.queryByText("Jiu-Jitsu · out/2026 (primeiro mês)")).toBeNull();
    expect(screen.queryByRole("switch", { name: "Isentar a Taxa de Matrícula" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Segunda Cobrança" })).toBeNull();
    expect(screen.queryByRole("radio", { name: /pelo portal/i })).toBeNull();

    fireEvent.change(screen.getByLabelText(/^Próximo Vencimento/), { target: { value: "2026-10-20" } });
    expect(await screen.findByText(/^Jiu-Jitsu: R\$/)).toHaveTextContent("Jiu-Jitsu: R$ 277,33, vence em 12/11/2026. A cobrança nasce em 02/11/2026. Inclui 22 dias até o vencimento.");
    expect(screen.getByText("Vence todo dia 12.")).toBeInTheDocument();
    expect(clean(screen.getByText(/^Vai nascer/).textContent)).toBe("Vai nascer 1 cobrança, total R$ 277,33.");
    expect(asked.at(-1)).toMatchObject({ alreadyTraining: true, nextDueOn: "2026-10-20", units: [{ unitId: UNIT }] });
    expect(asked.at(-1)!.units[0].feeExempt).toBeUndefined();
    await waitFor(() => expect(onForecast).toHaveBeenLastCalledWith(forecast));
    expect(screen.queryByText(/^Vence hoje/)).toBeNull();

    // trocar a data tira o número que valia: enquanto a prévia nova não chega, não há o que confirmar
    fireEvent.change(screen.getByLabelText(/^Próximo Vencimento/), { target: { value: TODAY } });
    expect(onForecast).toHaveBeenLastCalledWith(undefined);
    expect(screen.getByText("Vence hoje: a cobrança aparece amanhã. Se já foi paga, informe o vencimento do mês que vem.")).toBeInTheDocument();
  });

  it("RN-MAT-26: quem já tem dia lê que ele continua; a data recusada pelo servidor aparece no campo, sem voltar de etapa", async () => {
    onInvalid.mockReset();
    stub({
      preview: (body) =>
        body.alreadyTraining
          ? (HttpResponse.json({ code: "UNPROCESSABLE", message: "x", fields: [{ field: "nextDueOn", message: "use uma data até 08/11/2026" }] }, { status: 422 }) as unknown as Response)
          : (HttpResponse.json({ modalities: [], units: [], openDebt: { count: 0, totalCents: 0 }, ageWarnings: [], forecast: nowForecast(0, 0) }) as unknown as Response),
    });
    render(<Host mark={{ on: true, date: "" }} keptDay={12} />);
    expect(await screen.findByRole("switch", { name: "Já Treina Aqui" })).toBeChecked();
    expect(screen.getByText(/O vencimento continua no dia 12/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Próximo Vencimento/), { target: { value: "2027-03-01" } });
    expect(await screen.findByText("Use uma data até 08/11/2026.")).toBeInTheDocument();
    expect(onInvalid).not.toHaveBeenCalled();
  });
});
