// RF-PNL-01: dados fictícios do Início da plataforma (GET /platform/overview), na forma do contrato. Só números e nomes de organização (RN-PNL-01).
export const platformOverview = {
  revenue: { forecastCents: 3_148_000, previousForecastCents: 2_970_000, variationPercent: 6, payingOrganizations: 142, signups: 9, cancellations: 3 },
  funnel: {
    periodDays: 30,
    steps: [
      { key: "DEMO_OPENED", count: 1284, percent: 100 },
      { key: "SIGNUP_CLICKED", count: 212, percent: 16.5 },
      { key: "SIGNUPS", count: 61, percent: 4.8 },
      { key: "PAID", count: 38, percent: 3 },
    ],
  },
  usage: { activeOrganizations7d: 131, activeStudents: 9420, paidChargesMonth: 6815 },
  health: { errorsPerHour: 0.4, emailQueue: 12, webhookFailuresToday: 3, openDivergences: 2 },
  alerts: [
    { kind: "REFUND_REPEAT", organizationName: "Arena Fight Club", month: "2026-03", quantity: null, occurredAt: "2026-10-07T14:20:00Z" },
    { kind: "SEAT_SWAP", organizationName: "Team Rocha", month: null, quantity: 18, occurredAt: "2026-10-07T09:05:00Z" },
    { kind: "DIVERGENCE", organizationName: "Academia Alfa", month: null, quantity: null, occurredAt: "2026-10-06T18:40:00Z" },
    { kind: "WEBHOOK_FAILURE", organizationName: "Dojo Norte", month: null, quantity: null, occurredAt: "2026-10-06T11:15:00Z" },
  ],
};
