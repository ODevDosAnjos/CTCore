import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";

// issue 786 CA8 (RF-ACE-10, RF-POR-01): nenhuma função aparece em dois lugares da mesma moldura.
// O jsdom não aplica o CSS: desktop e celular estão no DOM ao mesmo tempo, então cada nome vale 1 no máximo em qualquer estado.
const L = (id: string, role: string) => ({ id, organizationId: "o", organizationName: "Academia Alfa", role, unitIds: [] });
const view = (role: string): SessionView => ({ account: { id: "a", email: "x@x.com", name: "Ana Silva" }, links: [L("l1", role), L("l2", "STUDENT")], activeLinkId: "l1", twoFactor: { enabled: false, required: false } });
const emptyHome = { reduced: false, students: [], familyOpenCents: 0, selectedStudentId: null, charges: { items: [], nextDueOn: null }, lessons: [], announcements: { unreadCount: 0, items: [] }, belts: [] };

function setup(role: string) {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(view(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/portal/shell", () => HttpResponse.json({ organization: { name: "Academia Alfa", logoUrl: null }, reduced: false, unreadAnnouncements: 3 })),
    http.get("/api/v1/portal/home", () => HttpResponse.json(emptyHome)),
    http.get("/api/v1/portal/term", () => HttpResponse.json([])),
    http.get("/api/v1/portal/students", () => HttpResponse.json([])),
    http.get("/api/v1/portal/modality-confirmations", () => HttpResponse.json([])),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const FUNCOES = {
  tema: /^Usar tema (escuro|claro)$|^Tema escuro$/i,
  sair: /^Sair da conta$/i,
  conta: /^Minha conta$/i,
  trocar: /^Trocar academia ou área$/i,
  notificacoes: /^(Notificações|Avisos)(,| \d|$)/i,
  recolher: /^(Recolher|Expandir) menu$/i,
};
const CONTROLES = ["button", "menuitem", "link", "switch"] as const;
const quantos = (re: RegExp) => CONTROLES.flatMap((r) => screen.queryAllByRole(r, { name: re, hidden: true })).length;
const expectNoMaximoUma = () => {
  for (const [nome, re] of Object.entries(FUNCOES)) expect(quantos(re), nome).toBeLessThanOrEqual(1);
};

describe("moldura sem repetição (issue 786 CA8)", () => {
  it("gestão: fechada, com o menu do avatar aberto e com o menu do celular aberto", async () => {
    const user = userEvent.setup();
    const { unmount } = setup("ADMINISTRATOR");
    await screen.findByRole("button", { name: /Menu da conta/i });
    expectNoMaximoUma();
    expect(quantos(FUNCOES.recolher)).toBe(1);
    expect(quantos(FUNCOES.tema) + quantos(FUNCOES.sair) + quantos(FUNCOES.conta) + quantos(FUNCOES.trocar)).toBe(0);
    await user.click(screen.getByRole("button", { name: /Menu da conta/i }));
    expectNoMaximoUma();
    for (const re of [FUNCOES.tema, FUNCOES.sair, FUNCOES.conta, FUNCOES.trocar]) expect(quantos(re)).toBe(1);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expectNoMaximoUma();
    for (const re of [FUNCOES.tema, FUNCOES.sair, FUNCOES.conta, FUNCOES.trocar]) expect(quantos(re)).toBe(1);
    unmount();
  });

  it("portal: sem sino na barra; Avisos só como aba; Tema, Sair, Minha conta e Trocar só no menu do avatar", async () => {
    const user = userEvent.setup();
    setup("STUDENT");
    await screen.findByRole("button", { name: /Menu da conta/i });
    // Avisos: a aba da barra e a de baixo são a mesma função em duas larguras (uma delas fica oculta pelo CSS).
    expect(screen.queryAllByRole("link", { name: /^Avisos/, hidden: true }).every((a) => a.closest("nav"))).toBe(true);
    expect(quantos(FUNCOES.tema) + quantos(FUNCOES.sair) + quantos(FUNCOES.conta) + quantos(FUNCOES.trocar)).toBe(0);
    await user.click(screen.getByRole("button", { name: /Menu da conta/i }));
    for (const re of [FUNCOES.tema, FUNCOES.sair, FUNCOES.conta, FUNCOES.trocar]) expect(quantos(re)).toBe(1);
    expect(screen.queryByRole("contentinfo")).toBeNull();
  });
});
