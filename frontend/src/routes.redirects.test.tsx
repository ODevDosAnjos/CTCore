import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Moved } from "./App";
import { buildMenu } from "@/features/permissions/buildMenu";
import { mockPermissions } from "@/mocks/permissions";
import { activeItemOf, findRoute, hrefOf, routes } from "./routes";

// #891 (R6, R7, R10): endereços novos de Pedidos e Comunicados, redirecionamento com consulta e menu por perfil.
const Where = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
};

function open(from: string) {
  const old = routes.find((r) => r.redirect && findRoute(from)?.id === r.id)!;
  render(
    <MemoryRouter initialEntries={[from]}>
      <Routes>
        <Route path={old.path} element={<Moved to={old.redirect!} tabs={old.tabs} />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
  return screen.getByTestId("where").textContent;
}

describe("endereços antigos de Pedidos e Comunicados (R6)", () => {
  it.each([
    ["/pedidos?kind=CLASS_CHANGE", "/operacao/pedidos?kind=CLASS_CHANGE"],
    ["/comunicados?novo=organizacao", "/operacao/comunicados?novo=organizacao"],
    ["/comunicados/novo?classId=k1", "/operacao/comunicados/novo?classId=k1"],
    ["/pedidos", "/operacao/pedidos"],
  ])("%s vai para %s", (from, to) => {
    expect(open(from)).toBe(to);
  });

  it("o destino já com consulta junta a do endereço antigo", () => {
    render(
      <MemoryRouter initialEntries={["/x?b=2"]}>
        <Routes>
          <Route path="/x" element={<Moved to="/y?aba=a" />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("where")).toHaveTextContent("/y?aba=a&b=2");
  });

  it("os endereços novos marcam o item certo e saem do mapa", () => {
    expect(hrefOf("requests")).toBe("/operacao/pedidos");
    expect(hrefOf("announcements")).toBe("/operacao/comunicados");
    expect(activeItemOf(findRoute("/operacao/comunicados/novo"))).toBe("announcements");
    expect(activeItemOf(findRoute("/operacao/pedidos"))).toBe("requests");
    expect(activeItemOf(findRoute("/cobrancas/atrasados"))).toBe("overdue");
    expect(activeItemOf(findRoute("/cobrancas/recebimentos"))).toBe("dailyReceipts");
    expect(activeItemOf(findRoute("/cobrancas/abc"))).toBe("collections");
    expect(activeItemOf(findRoute("/contas-a-pagar"))).toBe("payables");
    expect(activeItemOf(findRoute("/contas-a-pagar/resumo"))).toBe("payables");
  });
});

describe("endereços antigos de Organização e de Unidade (issue 1268)", () => {
  it.each([
    ["/configuracoes/organizacao", "/configuracoes/academia"],
    ["/configuracoes/organizacao?aba=geral", "/configuracoes/academia?aba=dados"],
    ["/configuracoes/organizacao?aba=termos&termo=IMAGE_USE", "/configuracoes/academia?aba=termos&termo=IMAGE_USE"],
    ["/configuracoes/unidades", "/configuracoes/academia"],
    ["/configuracoes/unidades/nova", "/configuracoes/academia"],
    ["/configuracoes/unidade?aba=links", "/configuracoes/academia?aba=links"],
    ["/configuracoes/unidade?aba=payments", "/configuracoes/academia?aba=recebimento"],
    ["/configuracoes/unidades/u1?aba=data", "/configuracoes/academia?aba=dados"],
    ["/configuracoes/unidades/u1?aba=modalities", "/configuracoes/academia?aba=modalidades"],
    ["/configuracoes/unidades/u1?aba=payments", "/configuracoes/academia?aba=recebimento"],
    ["/configuracoes/unidades/u1?aba=rules", "/configuracoes/academia?aba=regras"],
    ["/configuracoes/modalidades", "/configuracoes/academia?aba=modalidades"],
    ["/configuracoes/unidades/u1/permissoes", "/configuracoes/academia/permissoes"],
    ["/configuracoes/usuarios/permissoes", "/configuracoes/academia/permissoes"],
  ])("%s vai para %s", (from, to) => {
    expect(open(from)).toBe(to);
  });
});

describe("menu da gestão por perfil (R5, R7, R10)", () => {
  const t = (k: string) => k.replace(/^menu\.(groups|items)\./, "");
  const menu = (role: string, over = {}) => buildMenu({ ...mockPermissions(role), ...over }, t).map((g) => [g.id, g.items.map((i) => i.id)]);

  it("Coordenador: grupos e itens na ordem pedida, sem Comunicação", () => {
    const got = menu("COORDINATOR");
    expect(got.map(([g]) => g).slice(0, 4)).toEqual(["home", "people", "operation", "finance"]);
    expect(got).toContainEqual(["people", ["students", "teachers", "administrators"]]);
    expect(got).toContainEqual(["operation", ["agenda", "classes", "requests", "announcements", "graduation"]]);
    expect(got).toContainEqual(["finance", ["collections", "upcomingCharges", "overdue", "dailyReceipts", "payables", "plans", "benefits"]]);
    expect(got.map(([g]) => g)).not.toContain("communication");
  });

  it("Administrador sem Benefícios não vê o item; grupo sem itens some", () => {
    const got = menu("ADMINISTRATOR", { BENEFITS: "NONE" });
    expect(got).toContainEqual(["finance", ["collections", "upcomingCharges", "overdue", "dailyReceipts", "payables", "plans"]]);
    const none = menu("ADMINISTRATOR", { COLLECTIONS: "NONE", PLANS: "NONE", BENEFITS: "NONE" });
    expect(none.map(([g]) => g)).not.toContain("finance");
  });
});
