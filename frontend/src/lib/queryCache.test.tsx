import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { QueryPage, type Page } from "@/components/query/QueryPage";
import {
  SessionProvider,
  useSession,
  type SessionView,
} from "@/features/auth/SessionProvider";
import { api } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { QueryUnitContext, useApiQuery } from "@/lib/useApiQuery";
import { server } from "@/mocks/server";

type Row = { id: string; nome: string };
const columns = [{ key: "nome", label: "Nome", render: (r: Row) => r.nome }];
const rowsOf = (nome: string): Page<Row> => ({
  rows: [{ id: "1", nome }],
  total: 1,
});

const session = (activeLinkId: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [
    {
      id: "l1",
      organizationId: "o",
      organizationName: "Alfa",
      role: "COORDINATOR",
      unitIds: [],
    },
    {
      id: "l2",
      organizationId: "o2",
      organizationName: "Beta",
      role: "COORDINATOR",
      unitIds: [],
    },
  ],
  activeLinkId,
  twoFactor: { enabled: false, required: false },
});

function List({
  fetchPage,
  cacheKey = "alunos",
}: {
  fetchPage: () => Promise<Page<Row>>;
  cacheKey?: string;
}) {
  return (
    <QueryPage
      cacheKey={cacheKey}
      columns={columns}
      fetchPage={fetchPage}
      rowKey={(r) => r.id}
    />
  );
}
// Como no app, a tela só monta com a sessão pronta (o vínculo ativo entra na chave).
const Gate = ({ children }: { children: React.ReactNode }) =>
  useSession().state.status === "ready" ? <>{children}</> : null;
const inRouter = (ui: React.ReactElement) => (
  <MemoryRouter>
    <SessionProvider>
      <Gate>{ui}</Gate>
    </SessionProvider>
  </MemoryRouter>
);

function useSessionServer(link = "l1") {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(link))),
  );
}

describe("cache de consultas (#889)", () => {
  it("CA1, CA2: lista nunca aberta mostra o esqueleto; ao voltar mostra o dado guardado sem esqueleto e a busca por trás troca as linhas", async () => {
    useSessionServer();
    let call = 0;
    const fetchPage = vi.fn(async () => {
      call += 1;
      await new Promise((r) => setTimeout(r, 150));
      return rowsOf(call === 1 ? "Ana" : "Ana Nova");
    });
    const first = render(inRouter(<List fetchPage={fetchPage} />));
    expect((await screen.findAllByRole("status")).length).toBeGreaterThan(0); // CA2: nunca aberta, só o esqueleto
    expect(await screen.findByText("Ana")).toBeInTheDocument();
    first.unmount();

    render(inRouter(<List fetchPage={fetchPage} />));
    // O dado guardado aparece assim que a sessão chega, sem passar pelo esqueleto da lista.
    expect(await screen.findByText("Ana")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
    await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Ana Nova")).toBeInTheDocument();
  });

  it("CA4, CA5: escrita com sucesso busca de novo o que está na tela; escrita que falha não invalida", async () => {
    useSessionServer();
    let gets = 0;
    server.use(
      http.get("/api/v1/thing", () => HttpResponse.json({ n: ++gets })),
      http.put("/api/v1/thing", () => HttpResponse.json({}, { status: 200 })),
      http.put("/api/v1/broken", () =>
        HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }),
      ),
    );
    function Thing() {
      const { data } = useApiQuery<{ n: number }>("/thing");
      return (
        <>
          <p>n={data?.n ?? "-"}</p>
          <button
            onClick={() =>
              void api("/broken", { method: "PUT", body: {} }).catch(
                () => undefined,
              )
            }
          >
            falha
          </button>
          <button
            onClick={() => void api("/thing", { method: "PUT", body: {} })}
          >
            salva
          </button>
        </>
      );
    }
    const user = userEvent.setup();
    render(inRouter(<Thing />));
    expect(await screen.findByText("n=1")).toBeInTheDocument();
    await user.click(screen.getByText("falha"));
    await new Promise((r) => setTimeout(r, 100));
    expect(gets).toBe(1);
    await user.click(screen.getByText("salva"));
    expect(await screen.findByText("n=2")).toBeInTheDocument();
  });

  it("CA4 (ficha): a consulta guardada de outra tela fica velha e é buscada de novo ao voltar", async () => {
    useSessionServer();
    let name = "Ana";
    server.use(
      http.get("/api/v1/students/s1", () => HttpResponse.json({ name })),
      http.put("/api/v1/students/s1", () => {
        name = "Ana Nova";
        return HttpResponse.json({});
      }),
    );
    const Ficha = () => (
      <p>
        {useApiQuery<{ name: string }>("/students/s1").data?.name ??
          "carregando"}
      </p>
    );
    const first = render(inRouter(<Ficha />));
    expect(await screen.findByText("Ana")).toBeInTheDocument();
    first.unmount();
    await api("/students/s1", { method: "PUT", body: {} });
    render(inRouter(<Ficha />));
    expect(await screen.findByText("Ana Nova")).toBeInTheDocument();
  });

  it("CA6: a mesma consulta em outra unidade nunca mostra o dado da primeira", async () => {
    useSessionServer();
    server.use(
      http.get("/api/v1/thing", ({ request }) =>
        HttpResponse.json({ unit: request.headers.get("x-unit") }),
      ),
    );
    const Thing = () => (
      <p>
        {useApiQuery<{ unit: string }>("/thing").data ? "dado" : "esqueleto"}
      </p>
    );
    const Wrapper = ({ unit }: { unit: string }) =>
      inRouter(
        <QueryUnitContext.Provider value={unit}>
          <Thing />
        </QueryUnitContext.Provider>,
      );
    const view = render(<Wrapper unit="u1" />);
    expect(await screen.findByText("dado")).toBeInTheDocument();
    view.unmount();
    render(<Wrapper unit="u2" />);
    // Sem dado guardado para u2: primeiro o esqueleto.
    expect(await screen.findByText("esqueleto")).toBeInTheDocument();
    expect(await screen.findByText("dado")).toBeInTheDocument();
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .filter((q) => q.state.data),
    ).toHaveLength(2);
  });

  it("CA6: consultas esperam a escolha da unidade (valor nulo) em vez de usar uma chave provisória", async () => {
    useSessionServer();
    const fetched = vi.fn(() => HttpResponse.json({}));
    server.use(http.get("/api/v1/thing", fetched));
    const Thing = () => <p>{useApiQuery("/thing").status}</p>;
    render(
      inRouter(
        <QueryUnitContext.Provider value={null}>
          <Thing />
        </QueryUnitContext.Provider>,
      ),
    );
    expect(await screen.findByText("loading")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 100));
    expect(fetched).not.toHaveBeenCalled();
  });

  it("CA7, CA8: trocar de vínculo e sair esvaziam o cache", async () => {
    server.use(
      http.get("/api/v1/auth/session", () => HttpResponse.json(session("l1"))),
      http.get("/api/v1/thing", () => HttpResponse.json({ ok: 1 })),
    );
    const seen = vi.fn<(v: ReturnType<typeof useSession>) => void>();
    const ctx = () => seen.mock.lastCall![0];
    const Inner = () => <p>{useApiQuery("/thing").status}</p>;
    function Probe() {
      const value = useSession();
      seen(value);
      return value.state.status === "ready" ? <Inner /> : <p>sessão</p>;
    }
    render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    );
    expect(await screen.findByText("ready")).toBeInTheDocument();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(1);

    ctx().setSession(session("l2"));
    await waitFor(() =>
      expect(
        queryClient
          .getQueryCache()
          .getAll()
          .filter((q) => q.state.data),
      ).toHaveLength(0),
    );
    expect(await screen.findByText("ready")).toBeInTheDocument();

    ctx().clear();
    await waitFor(() =>
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0),
    );
  });

  it("CA8: sessão substituída esvazia o cache", async () => {
    server.use(
      http.get("/api/v1/auth/session", () => HttpResponse.json(session("l1"))),
      http.get("/api/v1/thing", () => HttpResponse.json({ ok: 1 })),
      http.get("/api/v1/other", () =>
        HttpResponse.json({ code: "SESSION_REPLACED" }, { status: 401 }),
      ),
    );
    const Inner = () => <p>{useApiQuery("/thing").status}</p>;
    function Probe() {
      return useSession().state.status === "ready" ? <Inner /> : <p>fora</p>;
    }
    render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    );
    expect(await screen.findByText("ready")).toBeInTheDocument();
    await api("/other").catch(() => undefined);
    expect(await screen.findByText("fora")).toBeInTheDocument();
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .filter((q) => q.state.data),
    ).toHaveLength(0);
  });

  it("CA9: 403, 404 e 500 viram sem permissão, não encontrado e erro; tentar de novo refaz a busca", async () => {
    useSessionServer();
    let code = 403;
    server.use(
      http.get("/api/v1/thing", () =>
        code === 200
          ? HttpResponse.json({})
          : HttpResponse.json({ code: "X" }, { status: code }),
      ),
    );
    function Thing() {
      const q = useApiQuery("/thing");
      return (
        <>
          <p>{q.status}</p>
          <button onClick={q.reload}>de novo</button>
        </>
      );
    }
    const user = userEvent.setup();
    render(inRouter(<Thing />));
    expect(await screen.findByText("forbidden")).toBeInTheDocument();
    for (const [next, status] of [
      [404, "notFound"],
      [500, "error"],
      [200, "ready"],
    ] as const) {
      code = next;
      await user.click(screen.getByText("de novo"));
      expect(await screen.findByText(status)).toBeInTheDocument();
    }
  });

  it("CA4: consulta que ficou em erro não volta a carregar com a escrita (não remonta a tela)", async () => {
    useSessionServer();
    let gets = 0;
    server.use(
      http.get(
        "/api/v1/broken",
        () => (gets++, HttpResponse.json({ code: "X" }, { status: 403 })),
      ),
      http.post("/api/v1/save", () => new HttpResponse(null, { status: 204 })),
    );
    function Broken() {
      return <p>{useApiQuery("/broken").status}</p>;
    }
    render(inRouter(<Broken />));
    expect(await screen.findByText("forbidden")).toBeInTheDocument();
    await api("/save", { method: "POST" });
    expect(screen.getByText("forbidden")).toBeInTheDocument();
    expect(gets).toBe(1);
  });

  it("consulta quieta fica velha com a escrita mas não é buscada de novo na hora", async () => {
    useSessionServer();
    let gets = 0;
    server.use(
      http.get("/api/v1/badge", () => (gets++, HttpResponse.json({ n: gets }))),
      http.post("/api/v1/save", () => new HttpResponse(null, { status: 204 })),
    );
    function Badge() {
      return (
        <p>
          {useApiQuery<{ n: number }>("/badge", false, { quiet: true }).data
            ?.n ?? "-"}
        </p>
      );
    }
    render(inRouter(<Badge />));
    expect(await screen.findByText("1")).toBeInTheDocument();
    await api("/save", { method: "POST" });
    await new Promise((r) => setTimeout(r, 50));
    expect(gets).toBe(1);
  });
});
