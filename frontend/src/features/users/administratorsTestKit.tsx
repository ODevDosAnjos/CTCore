import { render } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { StaffUser } from "./useUsers";

export const CENTRO = { id: "u1", name: "Unidade Centro" };
export const NORTE = { id: "u2", name: "Unidade Norte" };
export const user = (over: Partial<StaffUser> = {}): StaffUser => ({
  linkId: "k1",
  name: "Bruno",
  email: "bruno@alfa.test",
  role: "ADMINISTRATOR",
  units: [CENTRO],
  lastAccessAt: null,
  status: "ACTIVE",
  canManage: true,
  permissions: { refund: true, cancelCharge: true, revenue: true },
  ...over,
});
const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

function Where() {
  const { pathname, search } = useLocation();
  return <div data-testid="where">{pathname + search}</div>;
}

// Telas da ficha e da edição do Administrador (issue 902): o `get` devolve a lista pedida (com ENDED) e `calls` guarda as escritas.
export function setupAdmin(opts: { path: string; role?: string; rows?: StaffUser[]; read?: () => Response | Promise<Response>; lastAdmin?: boolean }) {
  const role = opts.role ?? "COORDINATOR";
  const rows = opts.rows ?? [user()];
  const calls: { method: string; path: string; body?: unknown }[] = [];
  queryClient.clear();
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [CENTRO, NORTE].map((u) => ({ ...u, shortName: u.id })) })),
    http.get("/api/v1/users", opts.read ?? (() => HttpResponse.json(rows))),
    http.post("/api/v1/users/:id/resend", () => {
      calls.push({ method: "POST", path: "resend" });
      return new HttpResponse(null, { status: 204 });
    }),
    http.put("/api/v1/users/:id/units", async ({ request }) => {
      calls.push({ method: "PUT", path: "units", body: await request.json() });
      if (opts.lastAdmin) return HttpResponse.json({ code: "LAST_UNIT_ADMINISTRATOR", fields: [{ field: "unitIds", message: CENTRO.id }] }, { status: 409 });
      return HttpResponse.json(user());
    }),
    http.put("/api/v1/users/:id/permissions", async ({ request }) => {
      calls.push({ method: "PUT", path: "permissions", body: await request.json() });
      return HttpResponse.json(user());
    }),
    http.delete("/api/v1/users/:id", () => {
      calls.push({ method: "DELETE", path: "deactivate" });
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const view = render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[opts.path]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  return { ...view, calls };
}
