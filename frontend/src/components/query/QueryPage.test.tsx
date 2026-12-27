import { act, render as rtlRender, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { Link, MemoryRouter } from "react-router";
import { currentLocation, history, LocationProbe, visit } from "@/test/location";
import { setDeviceNarrow } from "@/test/device";
import { queryClient } from "@/lib/queryClient";
import { QueryPage, type Page, type Query } from "./QueryPage";

// O estado da consulta vive no roteador (RNF-27): `go` escolhe o endereço inicial e `currentLocation` dá o `search` atual.
let url = "/";
const go = (u: string) => {
  url = u;
};
const render = (ui: React.ReactElement) =>
  rtlRender(
    <MemoryRouter initialEntries={[url]}>
      <LocationProbe />
      {ui}
    </MemoryRouter>,
  );

type Row = { id: string; nome: string };
const columns = [
  { key: "nome", label: "Nome", sortable: true, render: (r: Row) => r.nome },
];
const all: Row[] = Array.from({ length: 45 }, (_, i) => ({ id: String(i), nome: `Aluno ${i}` }));

function setup(fetchPage: (q: Query) => Promise<Page<Row>>, url = "/") {
  go(url);
  return render(<QueryPage cacheKey="test" columns={columns} fetchPage={fetchPage} rowKey={(r) => r.id} />);
}
const pager = (q: Query) => Promise.resolve({ rows: all.slice((q.pagina - 1) * q.tamanho, q.pagina * q.tamanho), total: 45 });

describe("QueryPage", () => {
  it("CA6: com searchPlaceholder usa o SearchBox e grava q; sem ele a caixa de sempre", async () => {
    go("/");
    const { unmount } = render(<QueryPage cacheKey="test" columns={columns} fetchPage={pager} rowKey={(r) => r.id} searchPlaceholder="Nome" />);
    await screen.findByText("Aluno 0");
    const box = screen.getByRole("searchbox", { name: "Buscar" });
    expect(box).toHaveAttribute("placeholder", "Nome");
    await userEvent.type(box, "a");
    await waitFor(() => expect(currentLocation().search).toBe("?q=a"));
    unmount();
    setup(pager);
    expect(screen.getByRole("searchbox", { name: "Buscar" })).not.toHaveAttribute("placeholder");
  });

  it("CA5/CA7: lê o endereço, pede só a página atual e atualiza o endereço ao filtrar", async () => {
    const fetchPage = vi.fn(pager);
    setup(fetchPage, "/?q=ana&pagina=2&ordem=nome");
    expect(await screen.findByText("Aluno 25")).toBeInTheDocument();
    expect(fetchPage).toHaveBeenLastCalledWith({ q: "ana", pagina: 2, ordem: "nome", filtros: {}, tamanho: 25 });
    expect(screen.getAllByRole("row")).toHaveLength(21);
    expect(screen.getByText("Página 2 de 2")).toBeInTheDocument();
    expect(screen.getByText("45 resultados")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Buscar" })).toHaveValue("ana");

    await userEvent.type(screen.getByRole("searchbox", { name: "Buscar" }), "x");
    await waitFor(() => expect(currentLocation().search).toBe("?q=anax&ordem=nome"));
    expect(fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ q: "anax", pagina: 1 }));
  });

  it("CA7: botões desabilitados nos extremos", async () => {
    setup(pager);
    await screen.findByText("Aluno 0");
    expect(screen.getByRole("button", { name: "Página Anterior" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Próxima Página" }));
    expect(await screen.findByText("Página 2 de 2")).toBeInTheDocument();
    expect(currentLocation().search).toBe("?pagina=2");
    expect(screen.getByRole("button", { name: "Próxima Página" })).toBeDisabled();
  });

  it.each([
    ["/", 25],
    ["/?tamanho=50", 50],
    ["/?tamanho=100", 100],
    ["/?tamanho=20", 25],
    ["/?tamanho=abc", 25],
  ])("RNF-02: %s pede páginas de %i, só 25, 50 ou 100 como no contrato", async (url, tamanho) => {
    const fetchPage = vi.fn(pager);
    setup(fetchPage, url);
    await screen.findByText("Aluno 0");
    expect(fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ tamanho }));
    expect(screen.getByRole("combobox", { name: "Itens por Página" })).toHaveValue(String(tamanho));
  });

  it("RNF-02: trocar o tamanho vai para o endereço e volta para a página 1", async () => {
    const fetchPage = vi.fn(pager);
    setup(fetchPage, "/?pagina=2");
    await screen.findByText("Aluno 25");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Itens por Página" }), "50");
    expect(currentLocation().search).toBe("?tamanho=50");
    expect(await screen.findByText("Página 1 de 1")).toBeInTheDocument();
    expect(fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ pagina: 1, tamanho: 50 }));

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Itens por Página" }), "25");
    expect(currentLocation().search).toBe("");
  });

  it("RNF-02: mostra o total com separador de milhar e no singular", async () => {
    setup(() => Promise.resolve({ rows: all.slice(0, 25), total: 2000 }));
    expect(await screen.findByText("2.000 resultados")).toBeInTheDocument();
    setup(() => Promise.resolve({ rows: all.slice(0, 1), total: 1 }), "/?q=um");
    expect(await screen.findByText("1 resultado")).toBeInTheDocument();
  });

  it("ordenação vai para o endereço", async () => {
    setup(pager);
    await userEvent.click(await screen.findByRole("button", { name: "Ordenar por Nome" }));
    expect(currentLocation().search).toBe("?ordem=nome");
    await userEvent.click(await screen.findByRole("button", { name: "Ordenar por Nome" }));
    expect(currentLocation().search).toBe("?ordem=-nome");
  });

  it("CA6: parâmetros inválidos usam os padrões; página fora do intervalo volta para a 1", async () => {
    const fetchPage = vi.fn((q: Query) => (q.pagina > 3 ? Promise.resolve({ rows: [], total: 45 }) : pager(q)));
    setup(fetchPage, "/?pagina=abc&ordem=zzz");
    expect(await screen.findByText("Aluno 0")).toBeInTheDocument();
    expect(fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ pagina: 1, ordem: "" }));

    go("/");
    setup(fetchPage, "/?pagina=99");
    await waitFor(() => expect(currentLocation().search).toBe(""));
    expect((await screen.findAllByText("Aluno 0")).length).toBeGreaterThan(0);
  });

  it("CA8: busca sem resultado com Limpar filtros; sem filtro mostra o vazio", async () => {
    setup(() => Promise.resolve({ rows: [], total: 0 }), "/?q=zzz");
    expect(await screen.findByText("Nenhum Resultado")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Limpar Filtros" }));
    expect(currentLocation().search).toBe("");
    expect(await screen.findByText("Nada por Aqui Ainda")).toBeInTheDocument();
  });

  it("erro com Tentar de novo e 403 sem permissão", async () => {
    const fetchPage = vi.fn().mockRejectedValueOnce(new Error("x")).mockImplementation(pager);
    setup(fetchPage);
    await userEvent.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByText("Aluno 0")).toBeInTheDocument();

    queryClient.clear(); // outra consulta: o dado guardado não vale
    setup(() => Promise.reject({ status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });
});

describe("QueryPage no roteador (#676)", () => {
  it("CA4: um Link para a mesma lista com outro filtro atualiza a lista e o voltar desfaz", async () => {
    const fetchPage = vi.fn(pager);
    go("/alunos");
    render(
      <>
        <Link to="/alunos?classId=t1">Ver todos</Link>
        <QueryPage cacheKey="test" columns={columns} fetchPage={fetchPage} rowKey={(r) => r.id} filterKeys={["classId"]} />
      </>,
    );
    await screen.findByText("Aluno 0");
    await userEvent.click(screen.getByRole("link", { name: "Ver todos" }));
    await waitFor(() => expect(fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ filtros: { classId: "t1" } })));
    expect(currentLocation().search).toBe("?classId=t1");
    act(() => void history(-1));
    await waitFor(() => expect(fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ filtros: {} })));
  });
});

describe("QueryPage com canvasPagination (CA4, CA5)", () => {
  const rows131 = Array.from({ length: 131 }, (_, i) => ({ id: String(i), nome: `Aluno ${i}` }));
  const big = (q: Query) => Promise.resolve({ rows: rows131.slice((q.pagina - 1) * q.tamanho, q.pagina * q.tamanho), total: 131 });

  it("mostra o intervalo, navega e volta à página 1 ao trocar o tamanho", async () => {
    go("/");
    render(<QueryPage cacheKey="test" columns={columns} fetchPage={big} rowKey={(r) => r.id} canvasPagination />);
    expect(await screen.findByText("1–25 de 131")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Página Anterior" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Próxima Página" }));
    expect(await screen.findByText("26–50 de 131")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole("combobox"), "50");
    expect(await screen.findByText("1–50 de 131")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole("combobox"), "25");
    act(() => void visit("/?pagina=6"));
    expect(await screen.findByText("126–131 de 131")).toBeInTheDocument();
  });

  it("sem a prop, a paginação atual continua", async () => {
    setup(big);
    expect(await screen.findByText("Página 1 de 6")).toBeInTheDocument();
    expect(screen.queryByText("1–25 de 131")).toBeNull();
  });
});

describe("QueryPage · cardsBelow", () => {
  const cards = (r: Row) => <span>Cartão {r.nome}</span>;
  const renderSm = (below?: "sm") => {
    go("/");
    render(<QueryPage cacheKey="test" columns={columns} fetchPage={pager} rowKey={(r) => r.id} cards={cards} cardsBelow={below} />);
  };
  afterEach(() => setDeviceNarrow(false));

  it("CA2: com \"sm\" abaixo de 640 px há cartões e nenhuma tabela", async () => {
    setDeviceNarrow(true);
    renderSm("sm");
    expect(await screen.findByText("Cartão Aluno 0")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("CA2: com \"sm\" a partir de 640 px há a tabela e nenhum cartão", async () => {
    setDeviceNarrow(false);
    renderSm("sm");
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.queryByText("Cartão Aluno 0")).toBeNull();
  });

  it("CA2: sem cardsBelow vale o padrão atual (as duas no DOM, trocadas por CSS)", async () => {
    setDeviceNarrow(true);
    renderSm();
    expect(await screen.findByText("Cartão Aluno 0")).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });
});

describe("QueryPage com canvasStates (#464)", () => {
  const withStates = (fetchPage: (q: Query) => Promise<Page<Row>>, url = "/") => {
    go(url);
    return render(<QueryPage cacheKey="test" columns={columns} fetchPage={fetchPage} rowKey={(r) => r.id} canvasStates searchPlaceholder="Buscar" />);
  };

  it("erro em cartão: Tentar de novo recarrega e a busca segue visível", async () => {
    const fetchPage = vi.fn().mockRejectedValueOnce(new Error("x")).mockImplementation(pager);
    withStates(fetchPage);
    expect(await screen.findByRole("heading", { name: "Não foi possível carregar" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByText("Aluno 0")).toBeInTheDocument();
  });

  it("#476: o cartão de erro leva título, texto e a ação extra da tela", async () => {
    go("/");
    render(
      <QueryPage
        cacheKey="test"
        columns={columns}
        fetchPage={() => Promise.reject(new Error("x"))}
        rowKey={(r) => r.id}
        canvasStates
        errorTitle="Não foi possível carregar as cobranças"
        errorText="A conexão caiu."
        errorSecondary={<a href="mailto:suporte@exemplo.test">Falar com o Suporte</a>}
      />,
    );
    expect(await screen.findByRole("heading", { name: "Não foi possível carregar as cobranças" })).toBeInTheDocument();
    expect(screen.getByText("A conexão caiu.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Falar com o Suporte" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it("vazio, sem permissão e carregando em cartão", async () => {
    withStates(() => Promise.resolve({ rows: [], total: 0 }));
    expect(await screen.findByRole("heading", { name: "Nada por Aqui Ainda" })).toHaveClass("uppercase");
    queryClient.clear();
    withStates(() => Promise.reject({ status: 403 }));
    expect(await screen.findAllByRole("heading", { name: "Você Não Tem Acesso" })).not.toHaveLength(0);
    queryClient.clear();
    withStates(() => new Promise(() => {}));
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
  });

  it("#465: carregando mostra o cabeçalho das colunas e 8 linhas de esqueleto; header recebe os totais", async () => {
    go("/");
    const header = vi.fn(({ total }: { total?: number }) => <p>{total === undefined ? "carregando…" : `total ${total}`}</p>);
    let done: (p: Page<Row>) => void = () => {};
    render(<QueryPage cacheKey="test" columns={columns} fetchPage={() => new Promise<Page<Row>>((r) => (done = r))} rowKey={(r) => r.id} canvasStates header={header} />);
    expect(screen.getByText("carregando…")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando…");
    expect(document.querySelectorAll("tbody tr")).toHaveLength(8);
    expect(document.querySelector("thead")).toHaveTextContent("Nome");
    done({ rows: all.slice(0, 2), total: 45 });
    expect(await screen.findByText("total 45")).toBeInTheDocument();
  });

  it("#465: abaixo de 640 px com cartões, o carregando tem 6 cartões de esqueleto", () => {
    setDeviceNarrow(true);
    go("/");
    render(<QueryPage cacheKey="test" columns={columns} fetchPage={() => new Promise<Page<Row>>(() => {})} rowKey={(r) => r.id} canvasStates cardsBelow="sm" cards={(r) => r.nome} />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(document.querySelectorAll("div[aria-hidden]")).toHaveLength(6);
    expect(document.querySelector("table")).toBeNull();
  });

  it("#470: defaultFilters vale sem o parâmetro no endereço, o valor do endereço vence e o padrão não conta como filtro", async () => {
    const fetchPage = vi.fn((): Promise<Page<Row>> => Promise.resolve({ rows: [], total: 0 }));
    go("/");
    const { unmount } = render(<QueryPage cacheKey="test" columns={columns} fetchPage={fetchPage} rowKey={(r) => r.id} filterKeys={["status"]} defaultFilters={{ status: "ACTIVE" }} filters={({ get }) => <p>status {get("status")}</p>} />);
    expect(await screen.findByText("Nada por Aqui Ainda")).toBeInTheDocument();
    expect(fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ filtros: { status: "ACTIVE" } }));
    expect(screen.getByText("status ACTIVE")).toBeInTheDocument();
    unmount();
    go("/?status=ALL");
    render(<QueryPage cacheKey="test" columns={columns} fetchPage={fetchPage} rowKey={(r) => r.id} filterKeys={["status"]} defaultFilters={{ status: "ACTIVE" }} />);
    await waitFor(() => expect(fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ filtros: { status: "ALL" } })));
    expect(await screen.findByText("Nenhum Resultado")).toBeInTheDocument();
  });

  it("#470: onRowClick abre a linha, menos quando o clique é num link ou botão", async () => {
    const onRowClick = vi.fn();
    go("/");
    render(<QueryPage cacheKey="test" columns={[{ key: "nome", label: "Nome", render: (r: Row) => <><span>{r.nome}</span><a href="#x">ver {r.id}</a></> }]} fetchPage={() => Promise.resolve({ rows: all.slice(0, 1), total: 1 })} rowKey={(r) => r.id} onRowClick={onRowClick} />);
    await userEvent.click(await screen.findByText("ver 0"));
    expect(onRowClick).not.toHaveBeenCalled();
    await userEvent.click(screen.getByText("Aluno 0"));
    expect(onRowClick).toHaveBeenCalledWith(all[0]);
  });
});
