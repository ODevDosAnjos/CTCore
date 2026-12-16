import { render } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { portalShellOk } from "@/test/portalShell";
import { LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { Invoice, SubscriptionView } from "./useSubscription";

export const session = (role: string, twoFactor = false): SessionView => ({
  account: { id: "a", email: "x@x.example", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Academia Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: twoFactor, required: false },
});

export const view: SubscriptionView = {
  status: "ACTIVE",
  notice: null,
  cycleStart: "2026-12-01",
  cycleEnd: "2027-01-01",
  seatsNow: 2,
  seatsPeak: 3,
  discount: { kind: "PERCENT", value: 20, cyclesLeft: 2 },
  nextInvoice: { baseCents: 9900, seats: 3, seatUnitCents: 2900, seatsCents: 8700, discountCents: 3720, totalCents: 12780, dueDate: "2027-01-01" },
  courtesyUntil: null,
  exportUntil: null,
  seatList: [
    { unitId: "u1", unitName: "Unidade Centro", adminName: "Bruno Lima" },
    { unitId: "u2", unitName: "Unidade Norte", adminName: "Carla Souza" },
  ],
  exportDays: 30,
  billing: { holderName: "Academia Alfa Ltda", holderDocument: "11222333000181", billingEmail: "financeiro@alfa.example" },
  card: { saved: true, renewAutomatically: true },
};

const inv = (id: string, start: string, end: string, status: Invoice["status"]): Invoice => ({
  id, cycleStart: start, cycleEnd: end, dueDate: end, baseCents: 9900, seats: 2, seatUnitCents: 2900, seatsCents: 5800, discountCents: 0, totalCents: 15700, status,
  paidAt: status === "PAID" ? `${start}T12:00:00Z` : null, paymentMethod: status === "PAID" ? "PIX" : null,
});
export const invoices: Invoice[] = [inv("i1", "2026-10-01", "2026-11-01", "PAID"), inv("i3", "2026-12-01", "2027-01-01", "OPEN"), inv("i2", "2026-11-01", "2026-12-01", "PAID")];

export function setup(role = "COORDINATOR", at = "/configuracoes/assinatura", opts: { view?: SubscriptionView | Response; invoices?: Invoice[]; twoFactor?: boolean } = {}) {
  queryClient.clear();
  const read = opts.view instanceof Response ? () => opts.view as Response : () => HttpResponse.json(opts.view ?? view);
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role, opts.twoFactor))),
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: false, units: [] })),
    http.get("/api/v1/subscription", read),
    http.get("/api/v1/subscription/invoices", () => HttpResponse.json(opts.invoices ?? invoices)),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/antes", at]} initialIndex={1}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
