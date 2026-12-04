import { pickReason } from "@/test/reason";
import { reasonValid } from "@/features/reasons/reasons";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { buildRequest, newModality } from "./request";
import { StepBilling } from "./StepBilling";
import type { ConclusionRequest, UnitDraft } from "./types";

const UNIT = "00000000-0000-0000-0000-000000000021";
const MODALITY = "00000000-0000-0000-0000-000000000103";
const clean = (s: string | null) => (s ?? "").replace(/\s/g, " ");

const mod = { ...newModality(), unitId: UNIT, modalityId: MODALITY, primaryClassId: "c", planId: "p" };

function stub({ fee = 8000, preview }: { fee?: number; preview?: (body: ConclusionRequest) => Response } = {}) {
  server.use(
    http.get(`/api/v1/units/${UNIT}`, () => HttpResponse.json({ id: UNIT, name: "Tijuca", settings: { dueDay: 10, enrollmentFeeEnabled: fee > 0, enrollmentFeeCents: fee, feesCents: {} } })),
    http.get(`/api/v1/units/${UNIT}/modalities`, () => HttpResponse.json({ canManage: true, items: [{ id: MODALITY, name: "Jiu-Jitsu", offered: true }] })),
    http.post("/api/v1/students/:id/enrollment/preview", async ({ request }) => {
      const body = (await request.json()) as ConclusionRequest;
      if (preview) return preview(body);
      const exempt = Boolean(body.units[0].feeExempt);
      return HttpResponse.json({
        modalities: [{ unitId: UNIT, modalityId: MODALITY, planId: "p", planName: "Livre", planCents: 15000, discountCents: 1500, monthlyCents: 13500 }],
        units: [{ unitId: UNIT, unitName: "Tijuca", dueDay: 10, firstDueOn: "2026-10-08", toleranceDays: 5, feeCents: exempt ? 0 : fee, feeExempt: exempt, feeExemptReason: exempt ? "OTHER" : null, feeExemptReasonText: exempt ? "bolsa" : null, firstChargeCents: exempt ? 13500 : 13500 + fee, secondDueOn: "2026-11-10" }],
        openDebt: { count: 0, totalCents: 0 },
      });
    }),
  );
}

function Host() {
  const [drafts, setDrafts] = useState<Record<string, UnitDraft>>({ [UNIT]: { feeExempt: false, feeExemptReason: { code: "", text: "" } } });
  const d = drafts[UNIT];
  return (
    <ThemeProvider>
      <StepBilling
        studentId="s1"
        request={buildRequest([mod], drafts)}
        ready={!d.feeExempt || reasonValid(d.feeExemptReason)}
        units={[{ id: UNIT, name: "Tijuca" }]}
        drafts={drafts}
        errors={{}}
        onChange={(_, next) => setDrafts({ [UNIT]: next })}
      />
    </ThemeProvider>
  );
}

describe("etapa 3: vencimento e primeira cobrança (CA13 a CA15)", () => {
  it("CA13, #651 CA13: sem escolha de dia, a prévia vem logo com o dia da unidade e a tabela com o total; a isenção mostra selo, valor riscado e total sem a taxa", async () => {
    stub();
    const user = userEvent.setup();
    render(<Host />);
    expect(await screen.findByText("Jiu-Jitsu · out/2026 (primeiro mês)")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText("Dia 10")).toBeInTheDocument();
    expect(screen.getByText(/É o dia de vencimento da unidade/)).toBeInTheDocument();
    expect(screen.getByText("O primeiro mês é sempre cheio e vence no dia da matrícula, com 5 dias de tolerância.")).toBeInTheDocument();
    expect(clean(screen.getByRole("row", { name: /Total/ }).textContent)).toContain("R$ 215,00");
    await user.click(screen.getByRole("switch", { name: "Isentar a taxa de matrícula" }));
    await pickReason(user, screen, "OTHER", "bolsa", /Motivo da isenção/);
    expect(await screen.findByText("Isenta")).toBeInTheDocument();
    expect(clean(screen.getByText(/R\$ 80,00/, { selector: "del" }).textContent)).toBe("R$ 80,00");
    await waitFor(() => expect(clean(screen.getByRole("row", { name: /Total/ }).textContent)).toContain("R$ 135,00"));
  });

  it("CA13: unidade sem taxa não mostra o interruptor nem a linha da taxa", async () => {
    stub({ fee: 0 });
    render(<Host />);
    await screen.findByText("Jiu-Jitsu · out/2026 (primeiro mês)");
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Taxa de matrícula")).toBeNull();
  });

  it("#651 CA12, CA13: a segunda cobrança vem calculada da prévia, sem campo de data, e o pedido não leva dueDay nem secondDueOn", async () => {
    const bodies: ConclusionRequest[] = [];
    stub({
      preview: (body) => {
        bodies.push(body);
        return HttpResponse.json({
          modalities: [{ unitId: UNIT, modalityId: MODALITY, planId: "p", planName: "Livre", planCents: 15000, discountCents: 0, monthlyCents: 15000 }],
          units: [{ unitId: UNIT, unitName: "Tijuca", dueDay: 10, firstDueOn: "2027-01-27", toleranceDays: 5, feeCents: 0, feeExempt: false, feeExemptReason: null, feeExemptReasonText: null, firstChargeCents: 15000, secondDueOn: "2027-03-10" }],
          openDebt: { count: 0, totalCents: 0 },
        }) as unknown as Response;
      },
    });
    render(<Host />);
    expect(await screen.findByText("Vence em 10/03/2027: o dia de vencimento da unidade, com pelo menos 15 dias depois da matrícula.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Data da segunda cobrança")).toBeNull();
    expect(bodies[0].modalities[0]).not.toHaveProperty("dueDay");
    expect(bodies[0].units[0]).not.toHaveProperty("secondDueOn");
  });
});
