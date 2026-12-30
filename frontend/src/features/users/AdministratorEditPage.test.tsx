import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { setupAdmin, user } from "./administratorsTestKit";

const heading = () => screen.findByRole("heading", { name: "Editar Administrador", level: 1 });
const keys = () => screen.findByRole("switch", { name: "Estornar" });
const save = () => screen.getByRole("button", { name: "Salvar" });

describe("AdministratorEditPage", () => {
  it("issue 1268: a tela não tem unidades, só as liberações, e não fala em custo (RN-ASS-20)", async () => {
    setupAdmin({ path: "/administradores/k1/editar" });
    await heading();
    await keys();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(/R\$|devolução|faturas?\b/)).toBeNull();
  });

  const released = (name: string) => screen.getByRole("switch", { name });

  it("RN-ACE-32: as três chegam como estão; salvar manda as liberações, avisa e volta à ficha", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar", rows: [user({ permissions: { refund: true, cancelCharge: false, revenue: true } })] });
    await heading();
    await keys();
    expect(released("Estornar")).toBeChecked();
    expect(released("Cancelar cobrança")).not.toBeChecked();
    expect(released("Ver o faturamento")).toBeChecked();
    await u.click(released("Estornar"));
    await u.click(save());
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/\/administradores\/k1$/));
    expect(calls).toEqual([{ method: "PUT", path: "permissions", body: { refund: false, cancelCharge: false, revenue: true } }]);
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Liberações atualizadas.");
  });

  it("salvar sem mudar nada volta à ficha sem escrever", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar" });
    await heading();
    await keys();
    await u.click(save());
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/\/administradores\/k1$/));
    expect(calls).toEqual([]);
  });

  it("convite pendente: Cancelar volta à ficha sem salvar", async () => {
    const u = userEvent.setup();
    const { calls } = setupAdmin({ path: "/administradores/k1/editar", rows: [user({ status: "PENDING" })] });
    await heading();
    await u.click(await keys());
    await u.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/administradores/k1");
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
    await keys();
    expect(await axeViolations(container)).toEqual([]);
  });
});
