import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { setupAdmin, user } from "./administratorsTestKit";

const heading = () => screen.findByRole("heading", { name: "Editar Administrador", level: 1 });
const box = (name: string) => screen.findByRole("checkbox", { name });
const save = () => screen.getByRole("button", { name: "Salvar" });

describe("AdministratorEditPage", () => {
  it("CA7: marcar unidade nova mostra o aumento; desmarcar mostra que não há devolução; salvar volta à ficha com aviso", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar?q=br" });
    await heading();
    expect(await box("Unidade Centro")).toBeChecked();
    expect(screen.queryByText(/pelas unidades incluídas/)).toBeNull();
    await u.click(await box("Unidade Norte"));
    expect(screen.getByText("+R$ 50,00/mês pelas unidades incluídas")).toBeInTheDocument();
    await u.click(await box("Unidade Centro"));
    expect(screen.getByText(/não gera devolução no ciclo/)).toBeInTheDocument();
    await u.click(save());
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/administradores/k1?q=br"));
    expect(calls).toEqual([{ method: "PUT", path: "units", body: { unitIds: ["u2"] } }]);
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Unidades atualizadas.");
  });

  it("convite pendente não mostra aumento; Cancelar volta à ficha sem salvar", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar", rows: [user({ status: "PENDING", seats: 0 })] });
    await heading();
    await u.click(await box("Unidade Norte"));
    expect(screen.queryByText(/pelas unidades incluídas/)).toBeNull();
    await u.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/administradores/k1");
    expect(calls).toEqual([]);
  });

  it("CA8: última unidade com Administrador mostra o aviso com o nome da unidade e fica na tela", async () => {
    const u = userEvent.setup();
    setupAdmin({ path: "/administradores/k1/editar", lastAdmin: true });
    await heading();
    await u.click(await box("Unidade Norte"));
    await u.click(await box("Unidade Centro"));
    await u.click(save());
    expect(await screen.findByText("Estas unidades ficariam sem Administrador ativo:")).toBeInTheDocument();
    expect(screen.getAllByText("Unidade Centro").length).toBeGreaterThan(1);
    expect(screen.getByTestId("where")).toHaveTextContent("/editar");
  });

  it("CA9: sem nenhuma unidade o erro aparece no campo e nada é enviado", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar" });
    await heading();
    await u.click(await box("Unidade Centro"));
    await u.click(save());
    expect(screen.getByText("Escolha ao menos uma unidade.")).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it("CA6 e CA10: inexistente mostra não encontrado; sem poder gerir ou 403 mostra sem permissão", async () => {
    const a = setupAdmin({ path: "/administradores/zzz/editar" });
    expect(await screen.findByRole("heading", { name: "Administrador Não Encontrado" })).toBeInTheDocument();
    a.unmount();
    const b = setupAdmin({ path: "/administradores/k1/editar", rows: [user({ canManage: false })] });
    expect(await screen.findByRole("heading", { name: "Você Não Tem Acesso" })).toBeInTheDocument();
    b.unmount();
    setupAdmin({ path: "/administradores/k1/editar", role: "ADMINISTRATOR", read: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByText("Esta área não está disponível para o seu perfil")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA12: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    setDeviceNarrow(true, dark);
    const { container } = setupAdmin({ path: "/administradores/k1/editar" });
    await heading();
    await box("Unidade Centro");
    expect(await axeViolations(container)).toEqual([]);
  });
});
