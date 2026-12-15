import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { OrganizationView } from "./useOrganization";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [
    {
      id: "l1",
      organizationId: "o",
      organizationName: "Alfa",
      role,
      unitIds: [],
    },
  ],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const rules: OrganizationView["rules"] = {
  deactivationDays: 30,
  formerStudentRetentionMonths: 12,
  trialRetentionMonths: 6,
  crossUnitTraining: "plan",
  notifyGraduation: true,
};
const BIA = { at: "2026-05-20T15:30:00Z", by: "Bia" };
const org: OrganizationView = {
  name: "Academia Alfa",
  holderDocument: "11222333000181",
  holderName: "Leão Ltda.",
  logoUrl: null,
  website: "https://alfa.example",
  instagram: null,
  facebook: null,
  youtube: null,
  version: 3,
  lastChange: BIA,
  rules,
  coordinator: {
    name: "Marcos Leão",
    email: "marcos@academialeao.example",
    twoFactorEnabled: true,
  },
};
const DIALOG = "Estes dados foram alterados por outra pessoa";

let writes: { version: string | null; body: Partial<OrganizationView> }[];
let stored: OrganizationView;

function setup(role: string, initial: OrganizationView = org, read?: () => Response | Promise<Response>) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  stored = initial;
  writes = [];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: false, units: [] })),
    http.get("/api/v1/organization", read ?? (() => HttpResponse.json(stored))),
    http.patch("/api/v1/organization", async ({ request }) => {
      const body = (await request.json()) as Partial<OrganizationView>;
      writes.push({ version: request.headers.get("If-Match"), body });
      stored = {
        ...stored,
        ...body,
        version: stored.version + 1,
      } as OrganizationView;
      return HttpResponse.json(stored);
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/configuracoes/organizacao?aba=regras"]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = async () => {
  await screen.findByRole("heading", { name: /^Organização$/i, level: 1 });
  await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
};
const days = () => screen.getByLabelText("Prazo para Bloquear por Atraso");
const save = () => screen.getByRole("button", { name: /^Salvar$/i });
const conflictOnce = () =>
  server.use(
    http.patch(
      "/api/v1/organization",
      () =>
        HttpResponse.json(
          {
            code: "EDIT_CONFLICT",
            message: "x",
            changed: false,
            fields: [],
            traceId: "t",
          },
          { status: 409 },
        ),
      { once: true },
    ),
  );

describe("RulesTab: aba Regras da Organização (issue 798, RF-ORG-01)", () => {
  it("CA1/CA2: abre com ?aba=regras, a segunda aba, e cada regra fica sob o seu grupo", async () => {
    setup("COORDINATOR", { ...org, rules: { ...rules, deactivationDays: 45 } });
    await ready();
    expect(screen.getAllByRole("tab")[1]).toHaveAccessibleName("Regras");
    expect(screen.getByRole("tab", { name: /^Regras$/i })).toHaveAttribute("aria-selected", "true");
    const group = (name: string) => within(screen.getByRole("heading", { name, level: 2 }).closest("section")!);
    expect(group("Cobrança").getByLabelText("Prazo para Bloquear por Atraso")).toHaveValue("45");
    expect(group("Alunos").getByLabelText("Acesso de Ex-aluno ao Histórico")).toHaveValue("12");
    expect(group("Alunos").getByRole("radio", { name: /^Depende do Plano$/i })).toBeChecked();
    expect(group("Aulas Experimentais").getByLabelText("Guardar Aulas Experimentais sem Matrícula")).toHaveValue("6");
    expect(screen.queryByLabelText(/^Nome da organização/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Regras da organização")).not.toBeInTheDocument();
  });

  it("CA3: valor fora da faixa ou vazio mostra a mensagem no campo e bloqueia o Salvar", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    for (const bad of ["14", "91", ""]) {
      await user.clear(days());
      if (bad) await user.type(days(), bad);
      expect(days()).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByText("Use um número inteiro de 15 a 90.")).toBeInTheDocument();
      expect(save()).toBeDisabled();
    }
    expect(writes).toEqual([]);
  });

  it("CA5: muda as regras, salva só elas (nome, titular e links iguais aos atuais), mostra o aviso e os valores novos; Descartar volta ao gravado", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    expect(save()).toBeDisabled();
    await user.clear(days());
    await user.type(days(), "45");
    await user.click(screen.getByRole("radio", { name: /^Não$/i }));
    await user.click(screen.getByRole("button", { name: /^Descartar$/i }));
    expect(days()).toHaveValue("30");
    expect(screen.getByRole("radio", { name: /^Depende do Plano$/i })).toBeChecked();
    await user.clear(days());
    await user.type(days(), "45");
    await user.clear(screen.getByLabelText("Acesso de Ex-aluno ao Histórico"));
    await user.type(screen.getByLabelText("Acesso de Ex-aluno ao Histórico"), "24");
    await user.clear(screen.getByLabelText("Guardar Aulas Experimentais sem Matrícula"));
    await user.type(screen.getByLabelText("Guardar Aulas Experimentais sem Matrícula"), "3");
    await user.click(screen.getByRole("radio", { name: /^Não$/i }));
    await user.click(save());
    expect(await screen.findByText("Dados salvos.")).toBeInTheDocument();
    expect(writes).toEqual([
      {
        version: "3",
        body: {
          name: "Academia Alfa",
          holderName: "Leão Ltda.",
          holderDocument: "11222333000181",
          website: "https://alfa.example",
          instagram: null,
          facebook: null,
          youtube: null,
          rules: {
            deactivationDays: 45,
            formerStudentRetentionMonths: 24,
            trialRetentionMonths: 3,
            crossUnitTraining: "denied",
            notifyGraduation: true,
          },
        },
      },
    ]);
    expect(days()).toHaveValue("45");
    expect(screen.getByRole("radio", { name: /^Não$/i })).toBeChecked();
    expect(save()).toBeDisabled();
  });

  it("CA7: o 400 com rules.<campo> aponta o campo", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    server.use(
      http.patch("/api/v1/organization", () =>
        HttpResponse.json(
          {
            code: "VALIDATION_ERROR",
            fields: [
              {
                field: "rules.trialRetentionMonths",
                message: "limite recusado pelo servidor",
              },
            ],
          },
          { status: 400 },
        ),
      ),
    );
    await user.clear(screen.getByLabelText("Guardar Aulas Experimentais sem Matrícula"));
    await user.type(screen.getByLabelText("Guardar Aulas Experimentais sem Matrícula"), "1");
    await user.click(save());
    expect(await screen.findByText("limite recusado pelo servidor")).toBeInTheDocument();
    expect(screen.getByLabelText("Guardar Aulas Experimentais sem Matrícula")).toHaveAttribute("aria-invalid", "true");
  });

  it("CA7: o 409 lista só as regras que diferem; Sobrescrever salva com a versão atual", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", {
      ...org,
      rules: { ...rules, deactivationDays: 60, crossUnitTraining: "denied" },
    });
    conflictOnce();
    await ready();
    await user.clear(days());
    await user.type(days(), "45");
    await user.click(screen.getByRole("radio", { name: /^Sim$/i }));
    await user.click(save());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    const item = (await within(dialog).findByText("Prazo para Bloquear por Atraso")).closest("li")!;
    expect(item).toHaveTextContent("Seu Valor: 45");
    expect(item).toHaveTextContent("Valor Atual: 60");
    expect(within(dialog).getByText("Treinar em Outra Unidade").closest("li")).toHaveTextContent("Seu Valor: Sim");
    expect(within(dialog).getByText("Treinar em Outra Unidade").closest("li")).toHaveTextContent("Valor Atual: Não");
    expect(within(dialog).queryByText("Nome da Organização")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /^Sobrescrever$/i }));
    expect(await screen.findByText("Dados salvos.")).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    expect(writes[0]?.version).toBe("3");
    expect(writes[0]?.body.rules).toMatchObject({
      deactivationDays: 45,
      crossUnitTraining: "allowed",
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("CA7: Recarregar descarta a edição e mostra os valores atuais", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { ...org, rules: { ...rules, deactivationDays: 60 } });
    conflictOnce();
    await ready();
    await user.clear(days());
    await user.type(days(), "45");
    await user.click(save());
    const dialog = await screen.findByRole("dialog", { name: DIALOG });
    await user.click(await within(dialog).findByRole("button", { name: /^Recarregar$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(days()).toHaveValue("60");
    await waitFor(() => expect(days()).toHaveFocus());
  });

  it("CA8: o Administrador vê tudo desabilitado, com o aviso de leitura e sem Salvar nem Descartar", async () => {
    setup("ADMINISTRATOR");
    await ready();
    expect(screen.getByText("Você pode ver estes dados, mas só o Coordenador altera.")).toBeInTheDocument();
    for (const input of screen.getAllByRole("textbox")) expect(input).toBeDisabled();
    for (const r of screen.getAllByRole("radio")) expect(r).toBeDisabled();
    for (const name of ["Salvar", "Descartar"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });

  it("CA10: carregando, erro com Tentar de novo e sem permissão aparecem abaixo das abas", async () => {
    const user = userEvent.setup();
    const first = setup("COORDINATOR", org, () => new Promise<Response>(() => {}));
    await waitFor(() => expect(screen.getByText("Carregando…")).toBeInTheDocument());
    first.unmount();
    let fail = true;
    const second = setup("COORDINATOR", org, () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(org)));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    expect(screen.getByRole("tablist", { name: /^Seções da Organização$/i })).toBeInTheDocument();
    fail = false;
    await user.click(retry);
    await ready();
    expect(days()).toHaveValue("30");
    second.unmount();
    setup("ADMINISTRATOR", org, () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    expect(await screen.findByRole("heading", { name: /^Você Não Tem Acesso$/i })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA10: a 360 px não tem violações no axe no tema %s, com erro de campo à vista e em leitura", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const first = setup("COORDINATOR");
    await ready();
    expect(await axeViolations(first.container)).toEqual([]);
    await user.clear(days());
    expect(screen.getByText("Use um número inteiro de 15 a 90.")).toBeInTheDocument();
    expect(await axeViolations(first.container)).toEqual([]);
    first.unmount();
    const second = setup("ADMINISTRATOR");
    await ready();
    expect(await axeViolations(second.container)).toEqual([]);
  });
});
