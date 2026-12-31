import type { Page } from "@playwright/test";

/**
 * RN-MAT-26: a conclusão da matrícula leva a quantidade e o total que a prévia mostrou. Para os cenários que matriculam direto na API simulada,
 * pede a prévia na própria página (o MSW vive nela) e devolve o corpo já confirmado.
 */
export function confirmed(page: Page, studentId: string, body: object): Promise<object> {
  return page.evaluate(
    async ([id, sent]) => {
      const r = await fetch(`/api/v1/students/${id as string}/enrollment/preview`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sent) });
      if (!r.ok) throw new Error(`prévia da matrícula: ${r.status}`);
      const { forecast } = (await r.json()) as { forecast: { count: number; totalCents: number } };
      return { ...(sent as object), confirmedCharges: { count: forecast.count, totalCents: forecast.totalCents } };
    },
    [studentId, body] as const,
  );
}
