import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { setupAdmin, user } from "./administratorsTestKit";

const heading = (name = "Bruno") => screen.findByRole("heading", { name, level: 1 });
const menuItems = async (u: ReturnType<typeof userEvent.setup>) => {
  await u.click(await screen.findByRole("button", { name: /^Ações de / }));
  const names = (await screen.findAllByRole("menuitem")).map((m) => m.textContent ?? "");
  await u.keyboard("{Escape}");
  return names;
};

describe("AdministratorPanel", () => {
  it("CA4: vínculo ativo mostra nome, selo, cartões, Editar e Desativar por último, sem valor em reais", async () => {
    const u = userEvent.setup();
    setupAdmin({ path: "/administradores/k1?q=br", rows: [user()] });
    await heading();
    expect(screen.queryByRole("heading", { level: 2, name: "Unidades" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Ativo").length).toBeGreaterThan(0);
    expect(screen.getByText("bruno@alfa.test")).toBeInTheDocument();
    expect(screen.queryByText("Unidade Centro")).not.toBeInTheDocument();
    for (const t of ["E-mail", "Acesso"]) expect(screen.getByRole("heading", { level: 2, name: t })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
    expect(await menuItems(u)).toEqual(["Desativar"]);
    expect(document.body.textContent).not.toMatch(/R\$/);
    const trail = screen.getByRole("navigation", { name: "Você Está em" });
    expect(within(trail).getByRole("link", { name: "Administradores" })).toHaveAttribute("href", "/administradores?q=br");
  });

  it("RN-ACE-32: a ficha diz o que está liberado e o que não está", async () => {
    setupAdmin({ path: "/administradores/k1", rows: [user({ permissions: { refund: true, cancelCharge: false, revenue: false } })] });
    await heading();
    const section = screen.getByRole("heading", { level: 2, name: "O que Está Liberado" }).closest("section")!;
    expect(section).toHaveTextContent(/Estornar\s*Liberado/);
    expect(section).toHaveTextContent(/Cancelar cobrança\s*Não liberado/);
    expect(section).toHaveTextContent(/Ver o faturamento\s*Não liberado/);
  });

  it("CA4: Editar leva à edição com a consulta da lista", async () => {
    const u = userEvent.setup();
    setupAdmin({ path: "/administradores/k1?q=br" });
    await heading();
    await u.click(screen.getByRole("button", { name: "Editar" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/administradores/k1/editar?q=br");
  });

  it("CA5: convite pendente tem selo e Reenviar antes de Desativar; reenviar chama a rota", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1", rows: [user({ status: "PENDING" })] });
    await heading();
    expect(screen.getAllByText("Convite Enviado").length).toBeGreaterThan(0);
    expect(await menuItems(u)).toEqual(["Reenviar Convite", "Desativar"]);
    await u.click(screen.getByRole("button", { name: /^Ações de / }));
    await u.click(await screen.findByRole("menuitem", { name: "Reenviar Convite" }));
    expect(await screen.findByText("Convite reenviado.")).toBeInTheDocument();
    expect(calls).toEqual([{ method: "POST", path: "resend" }]);
  });

  it("CA5: vínculo desativado abre em leitura, sem Editar nem menu", async () => {
    setupAdmin({ path: "/administradores/k1", rows: [user({ status: "ENDED" })] });
    await heading();
    expect(screen.getAllByText("Desativado").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Ações de / })).toBeNull();
  });

  it("CA10: o próprio Coordenador (canManage falso) não tem ações", async () => {
    setupAdmin({ path: "/administradores/k1", rows: [user({ canManage: false })] });
    await heading();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Ações de / })).toBeNull();
  });

  it("desativar pede confirmação, chama a rota e a ficha passa a Desativado", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1" });
    await heading();
    await u.click(await screen.findByRole("button", { name: /^Ações de / }));
    await u.click(await screen.findByRole("menuitem", { name: "Desativar" }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Desativar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls).toEqual([{ method: "DELETE", path: "deactivate" }]);
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Administrador desativado.");
  });

  it("CA6: vínculo inexistente mostra não encontrado; 403 sem permissão; erro com Tentar de novo", async () => {
    const u = userEvent.setup();
    const a = setupAdmin({ path: "/administradores/zzz" });
    expect(await screen.findByRole("heading", { name: "Administrador Não Encontrado" })).toBeInTheDocument();
    a.unmount();
    const b = setupAdmin({ path: "/administradores/k1", read: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByRole("heading", { name: "Você Não Tem Acesso" })).toBeInTheDocument();
    b.unmount();
    let n = 0;
    setupAdmin({ path: "/administradores/k1", read: () => (++n === 1 ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json([user()])) });
    await u.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    await heading();
  });

  it("CA11: o Administrador (não Coordenador) vê sem permissão, pois o servidor responde 403", async () => {
    setupAdmin({ path: "/administradores/k1", role: "ADMINISTRATOR", read: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByText("Esta área não está disponível para o seu perfil")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Administradores" })).toBeNull();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA12: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    setDeviceNarrow(true, dark);
    const { container } = setupAdmin({ path: "/administradores/k1" });
    await heading();
    expect(await axeViolations(container)).toEqual([]);
  });
});
