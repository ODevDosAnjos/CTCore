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
  it("CA7: trocar as unidades não fala em custo (RN-ASS-20); salvar volta à ficha com aviso", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar?q=br" });
    await heading();
    expect(await box("Unidade Centro")).toBeChecked();
    await u.click(await box("Unidade Norte"));
    await u.click(await box("Unidade Centro"));
    expect(screen.queryByText(/R\$|devolução|\bfaturas?\b/)).toBeNull();
    await u.click(save());
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/administradores/k1?q=br"));
    expect(calls).toEqual([{ method: "PUT", path: "units", body: { unitIds: ["u2"] } }]);
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Unidades atualizadas.");
  });

  const released = (name: string) => screen.getByRole("switch", { name });

  it("RN-ACE-32: as três chegam como estão; salvar manda só as liberações quando as unidades não mudaram", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar", rows: [user({ permissions: { refund: true, cancelCharge: false, revenue: true } })] });
    await heading();
    await box("Unidade Centro");
    expect(released("Estornar")).toBeChecked();
    expect(released("Cancelar cobrança")).not.toBeChecked();
    expect(released("Ver o faturamento")).toBeChecked();
    await u.click(released("Estornar"));
    await u.click(save());
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/\/administradores\/k1$/));
    expect(calls).toEqual([{ method: "PUT", path: "permissions", body: { refund: false, cancelCharge: false, revenue: true } }]);
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Liberações atualizadas.");
  });

  it("RN-ACE-32: mudando os dois, as liberações vão antes das unidades", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar" });
    await heading();
    await u.click(await box("Unidade Norte"));
    await u.click(released("Ver o faturamento"));
    await u.click(save());
    await waitFor(() => expect(screen.getByTestId("toast-live")).toHaveTextContent("Alterações salvas."));
    expect(calls).toEqual([
      { method: "PUT", path: "permissions", body: { refund: true, cancelCharge: true, revenue: false } },
      { method: "PUT", path: "units", body: { unitIds: ["u1", "u2"] } },
    ]);
  });

  it("RN-ACE-32: se as unidades são recusadas, as liberações já foram e a tela fica com o aviso", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar", lastAdmin: true });
    await heading();
    await u.click(await box("Unidade Norte"));
    await u.click(await box("Unidade Centro"));
    await u.click(released("Estornar"));
    await u.click(save());
    expect(await screen.findByText("Estas unidades ficariam sem Administrador ativo:")).toBeInTheDocument();
    expect(calls.map((c) => c.path)).toEqual(["permissions", "units"]);
    expect(screen.getByTestId("where")).toHaveTextContent("/editar");
  });

  it("salvar sem mudar nada volta à ficha sem escrever", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar" });
    await heading();
    await box("Unidade Centro");
    await u.click(save());
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/\/administradores\/k1$/));
    expect(calls).toEqual([]);
  });

  it("convite pendente: Cancelar volta à ficha sem salvar", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar", rows: [user({ status: "PENDING" })] });
    await heading();
    await u.click(await box("Unidade Norte"));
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
