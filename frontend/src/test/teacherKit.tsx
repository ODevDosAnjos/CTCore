import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { TeacherDetail, TeacherOptions } from "@/features/teachers/useTeachers";

// Montagem comum dos testes do formulário do professor (cadastro e edição, ambos em tela), com a API simulada por MSW.
export const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
export const options: TeacherOptions = {
  modalities: [
    { id: "m1", name: "Jiu-Jitsu", graduationEnabled: true, levels: [{ id: "l1", name: "Branca", maxDegree: 4 }, { id: "l2", name: "Azul", maxDegree: 4 }] },
    { id: "m2", name: "Judô", graduationEnabled: false, levels: [] },
  ],
};
export const detail = (over: Partial<TeacherDetail> = {}): TeacherDetail => ({
  id: "t1",
  name: "Ana Souza",
  photoUrl: null,
  bio: "Faixa preta.",
  email: "ana@alfa.test",
  phone: "11912345678",
  directoryConsent: true,
  consentDeclaredByManagement: true,
  status: "ACTIVE",
  canChangeIdentity: true,
  modalities: [{ id: "m1", name: "Jiu-Jitsu", levelId: "l2", level: "Azul", degree: 3, levelColor: "#1E40AF", levelSecondaryColor: null }],
  units: [{ id: "u1", name: "Centro" }],
  classes: [],
  upcomingClasses: [],
  substitutions: [],
  lastAccessAt: null,
  access: "NONE",
  cpf: null,
  postalCode: null,
  street: null,
  number: null,
  complement: null,
  district: null,
  city: null,
  state: null,
  remuneration: { kind: "NONE", amountCents: null, dueDay: null, unitId: null },
  management: { canChange: true, units: [{ unitId: "u1", name: "Centro", enabled: false, invitePending: false }] },
  ...over,
});

// jsdom não decodifica imagem nem desenha em canvas: Image, URL e canvas são trocados por simulações (como no teste do corte).
class FakeImage {
  width = 800;
  height = 600;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_: string) {
    queueMicrotask(() => this.onload?.());
  }
}
export function stubImageApis() {
  beforeEach(() => {
  vi.stubGlobal("Image", FakeImage);
  URL.createObjectURL = vi.fn(() => "blob:foto");
  URL.revokeObjectURL = vi.fn();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
  HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback) => cb(new Blob(["png"], { type: "image/png" }))) as never;
  });
  afterEach(() => vi.unstubAllGlobals());
}

export const sent: { method: string; url: string; body: unknown }[] = [];
export const state: { current: TeacherDetail } = { current: detail() };

// Endereço atual, para conferir para onde a tela navegou.
function Where() {
  const { pathname, search } = useLocation();
  return <aside aria-label="endereço" data-testid="where">{pathname + search}</aside>;
}

export function setup(opts: { role?: string; path?: string; optionsResponse?: () => Response | Promise<Response>; listResponse?: () => Response } = {}) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  const role = opts.role ?? "COORDINATOR";
  const path = opts.path ?? "/professores";
  sent.length = 0;
  state.current = detail();
  window.history.replaceState(null, "", path);
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }, { id: "u2", name: "Norte", shortName: "n" }] })),
    http.get("/api/v1/modalities", () => HttpResponse.json([])),
    http.get("/api/v1/teachers", () => (opts.listResponse ? opts.listResponse() : HttpResponse.json({ items: [], page: 1, size: 25, total: 0 }))),
    http.get("/api/v1/teachers/options", () => (opts.optionsResponse ? opts.optionsResponse() : HttpResponse.json(options))),
    http.get("/api/v1/teachers/t1", () => HttpResponse.json(state.current)),
    http.get("/api/v1/teachers/n1", () => HttpResponse.json(detail({ id: "n1", name: "Nova Pessoa" }))),
    http.post("/api/v1/teachers", async ({ request }) => {
      sent.push({ method: "POST", url: "/teachers", body: await request.json() });
      return HttpResponse.json(detail({ id: "n1", name: "Nova Pessoa" }), { status: 201 });
    }),
    http.post("/api/v1/teachers/n1/access", async ({ request }) => {
      sent.push({ method: "POST", url: "/teachers/n1/access", body: await request.json() });
      return HttpResponse.json(detail({ id: "n1", name: "Nova Pessoa", access: "PENDING" }));
    }),
    http.put("/api/v1/teachers/t1", async ({ request }) => {
      const body = (await request.json()) as { name: string };
      sent.push({ method: "PUT", url: "/teachers/t1", body });
      state.current = detail({ name: body.name });
      return HttpResponse.json(state.current);
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <Where />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

export const fillNew = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) => {
  await user.type(await within(dialog).findByLabelText(/^Nome completo \*$/i), "Nova Pessoa");
  await user.type(within(dialog).getByLabelText(/^E-mail \*$/i), "nova@alfa.test");
  await user.type(within(dialog).getByLabelText(/^Celular \*$/i), "11988887777");
  await user.click(within(dialog).getByRole("checkbox", { name: "Centro" }));
};

export const openNew = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("link", { name: "Novo professor" }));
  await screen.findByRole("heading", { name: /^Novo Professor$/i, level: 1 });
  return document.body;
};

