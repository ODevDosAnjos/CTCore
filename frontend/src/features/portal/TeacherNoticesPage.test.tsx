import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import type { AppNotification } from "@/features/notifications/useNotifications";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

const session: SessionView = {
  account: { id: "a", email: "x@x.com", name: "Paulo Souza" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "TEACHER", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
};
const notification = (id: string, over: Partial<AppNotification> = {}): AppNotification => ({
  id, type: "PORTAL_REQUEST", group: "TODAY", createdAt: "2026-12-07T09:00:00Z", readAt: null, refType: null, refId: null, params: { studentName: "Aluno Teste" }, unitId: null, unitName: null, ...over,
});
const announcement = { id: "c1", date: "2026-12-01T12:00:00Z", target: { kind: "CLASS", id: "t1", name: "Judô Infantil" }, title: "Aula especial", type: "GENERAL", author: "Paulo", status: "SENT", recipients: 4, reads: 1, pinnedUntil: null, estimatedRecipients: null, editable: false, body: "Não haverá aula.\n\n- Tragam o quimono\n<img src=x onerror=alert(1)>" };

interface Over {
  items?: AppNotification[];
  announcements?: () => Response | Promise<Response>;
  notifications?: () => Response | Promise<Response>;
  perms?: Record<string, string>;
}
function setup(over: Over = {}) {
  let items = over.items ?? [];
  const reads: string[] = [];
  const unread = () => items.filter((n) => n.readAt === null).length;
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions("TEACHER"), ...over.perms } })),
    http.get("/api/v1/portal/shell", () => HttpResponse.json({ organization: { name: "Academia Alfa", logoUrl: null }, reduced: false, unreadAnnouncements: unread(), unit: null })),
    http.get("/api/v1/notifications", over.notifications ?? (() => HttpResponse.json({ items, unreadCount: unread() }))),
    http.post("/api/v1/notifications/read-all", () => {
      items = items.map((n) => ({ ...n, readAt: "2026-12-07T10:00:00Z" }));
      return HttpResponse.json({ changed: 1 });
    }),
    http.post("/api/v1/notifications/:id/read", ({ params }) => {
      reads.push(String(params.id));
      items = items.map((n) => (n.id === params.id ? { ...n, readAt: "2026-12-07T10:00:00Z" } : n));
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("/api/v1/announcements", over.announcements ?? (() => HttpResponse.json({ items: [announcement], total: 1 }))),
  );
  const view = render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/avisos"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  return { ...view, reads };
}
const tab = () => screen.getAllByRole("link", { name: /^Avisos/ })[0];

describe("TeacherNoticesPage: Avisos do Professor (#789)", () => {
  it("CA5: mostra as notificações agrupadas e os comunicados; abrir uma marca como lida e baixa o contador da aba na hora", async () => {
    const user = userEvent.setup();
    const { reads } = setup({ items: [notification("n1"), notification("n2", { group: "WEEK" })] });
    expect(await screen.findByRole("heading", { level: 1, name: "Avisos" })).toBeInTheDocument();
    expect(await screen.findByText("Hoje")).toBeInTheDocument();
    expect(screen.getByText("Esta Semana")).toBeInTheDocument();
    expect(await screen.findByText("Aula especial")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Comunicados das suas turmas" })).toBeInTheDocument();
    await waitFor(() => expect(tab()).toHaveTextContent("2"));
    expect(tab()).toHaveAttribute("aria-current", "page");
    const first = within(screen.getByRole("region", { name: "Notificações" })).getAllByRole("link")[0];
    await user.click(first);
    await waitFor(() => expect(reads).toHaveLength(1));
    await waitFor(() => expect(screen.getAllByRole("link", { name: /^Avisos/ })[0]).toHaveTextContent(/Avisos\s*1/));
  });

  it("CA5: Marcar todas como lidas zera o contador da aba", async () => {
    const user = userEvent.setup();
    setup({ items: [notification("n1"), notification("n2")] });
    await waitFor(() => expect(tab()).toHaveTextContent("2"));
    await user.click(await screen.findByRole("button", { name: "Marcar Todas Como Lidas" }));
    await waitFor(() => expect(tab()).not.toHaveTextContent(/\d/));
  });

  it("CA8 (issue 904): o Professor lê os comunicados sem a permissão de comunicados e não vê botão de envio", async () => {
    setup({ perms: { ANNOUNCEMENTS: "NONE" }, items: [notification("n1")] });
    expect(await screen.findByText("Hoje")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Comunicados" })).toBeInTheDocument();
    expect(await screen.findByText("Aula especial")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /enviar/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /enviar/i })).toBeNull();
  });

  it("CA5 e CA6 (issue 1188): tocar no comunicado mostra o texto com as quebras, sempre como texto, e tocar de novo fecha", async () => {
    const user = userEvent.setup();
    const { container } = setup();
    const row = await screen.findByRole("button", { name: /Aula especial/ });
    expect(row).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/Não haverá aula/)).toBeNull();
    expect(screen.queryByText("Enviado")).toBeNull();
    await user.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    const text = screen.getByText(/Não haverá aula/);
    expect(text.textContent).toBe(announcement.body);
    expect(text).toHaveClass("whitespace-pre-wrap");
    expect(container.querySelector("img[src='x']")).toBeNull();
    row.focus();
    await user.keyboard("{Enter}");
    expect(row).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/Não haverá aula/)).toBeNull();
  });

  it("CA6: sem nada, estados vazios das duas partes", async () => {
    setup({ announcements: () => HttpResponse.json({ items: [], total: 0 }) });
    expect(await screen.findByText("Nenhuma Notificação")).toBeInTheDocument();
    expect(await screen.findByText("Nenhum comunicado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Marcar Todas Como Lidas" })).toBeNull();
  });

  it("CA6: falha de leitura mostra o erro com Tentar de novo e 403 mostra o estado sem permissão, em cada parte", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup({
      announcements: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json({ items: [announcement], total: 1 })),
      notifications: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }),
    });
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    expect(await screen.findByRole("heading", { name: "Você Não Tem Acesso" })).toBeInTheDocument();
    fail = false;
    await user.click(retry);
    expect(await screen.findByText("Aula especial")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA15: 360 px no tema %s sem violação do axe", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup({ items: [notification("n1")] });
    await userEvent.click(await screen.findByRole("button", { name: /Aula especial/ }));
    await screen.findByText("Hoje");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
