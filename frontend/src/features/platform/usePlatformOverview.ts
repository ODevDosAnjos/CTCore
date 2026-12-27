import { useResource } from "@/features/students/useStudentRecord";

// Espelha PlatformOverview do OpenAPI (RF-PNL-01); valores em centavos.
export interface PlatformStep {
  key: "DEMO_OPENED" | "SIGNUP_CLICKED" | "SIGNUPS" | "PAID";
  count: number;
  percent: number;
}
export interface PlatformAlert {
  kind: "REFUND_REPEAT" | "SEAT_SWAP" | "DIVERGENCE" | "WEBHOOK_FAILURE";
  organizationName: string;
  month: string | null;
  quantity: number | null;
  occurredAt: string;
}
export interface PlatformOverviewData {
  revenue: { forecastCents: number; previousForecastCents: number; variationPercent: number | null; payingOrganizations: number; signups: number; cancellations: number };
  funnel: { periodDays: number; steps: PlatformStep[] };
  usage: { activeOrganizations7d: number; activeStudents: number; paidChargesMonth: number };
  health: { errorsPerHour: number; emailQueue: number; webhookFailuresToday: number; openDivergences: number };
  alerts: PlatformAlert[];
}

export const usePlatformOverview = () => useResource<PlatformOverviewData>("/platform/overview");
