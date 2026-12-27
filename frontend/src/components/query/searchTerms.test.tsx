import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Link, MemoryRouter, useLocation, useNavigate } from "react-router";
import { currentLocation, LocationProbe } from "@/test/location";
import { forgetTerms } from "./searchTerms";
import { QueryPrefix, useQueryParams } from "./useQueryParams";

const HIDDEN = /^~[0-9a-f]{16}$/;
const param = (name: string) => new URLSearchParams(currentLocation().search).get(name) ?? "";

function List({ prefix = "" }: { prefix?: string }) {
  return (
    <QueryPrefix.Provider value={prefix}>
      <Box />
    </QueryPrefix.Provider>
  );
}
function Box() {
  const { get, set, clear } = useQueryParams();
  const [text, setText] = useState("");
  const { search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output>{get("q")}</output>
      <input aria-label="Termo" value={text} onChange={(e) => setText(e.target.value)} />
      <button onClick={() => set({ q: text })}>Buscar</button>
      <button onClick={() => set({ status: "ACTIVE" })}>Filtrar</button>
      <button onClick={clear}>Limpar</button>
      <Link to={{ pathname: "/ficha", search }}>Ficha</Link>
      <Link to={{ pathname: "/lista", search }}>Trilha</Link>
      <button onClick={() => void navigate(-1)}>Voltar</button>
    </>
  );
}
const open = (url = "/lista", prefix = "") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <LocationProbe />
      <List prefix={prefix} />
    </MemoryRouter>,
  );
const click = (name: string, role = "button") => userEvent.click(screen.getByRole(role, { name }));
async function find(term: string) {
  await userEvent.clear(screen.getByLabelText("Termo"));
  await userEvent.type(screen.getByLabelText("Termo"), term);
  await click("Buscar");
}

// Issue 1200 (CA18): CPF e telefone filtram a lista sem aparecer no endereço.
describe("busca com CPF ou telefone", () => {
  it.each(["529.982.247-25", "52998224725", "(21) 98765-4321", "+55 21 98765", "52998-22"])("%s vira uma senha no endereço e continua sendo o termo da lista", async (term) => {
    localStorage.clear();
    sessionStorage.clear();
    open();
    await find(term);
    expect(param("q")).toMatch(HIDDEN);
    expect(screen.getByRole("status")).toHaveTextContent(term);
    expect(currentLocation().search).not.toContain(term.replace(/\D/g, ""));
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
  });

  it("a senha é sorteada: o mesmo termo nunca dá a mesma", async () => {
    open();
    await find("52998224725");
    const first = param("q");
    await find("52998224725");
    expect(param("q")).toMatch(HIDDEN);
    expect(param("q")).not.toBe(first);
  });

  it.each(["Ana", "ana.souza@alfa.test", "Turma 2026", "123", "~Ana"])("%s continua no endereço", async (term) => {
    open();
    await find(term);
    expect(param("q")).toBe(term);
    expect(screen.getByRole("status")).toHaveTextContent(term);
  });

  it("o termo fica ao mudar um filtro, abrir a ficha, voltar pela trilha e voltar pelo navegador", async () => {
    open();
    await find("52998224725");
    await click("Filtrar");
    expect(param("status")).toBe("ACTIVE");
    await click("Ficha", "link");
    await click("Trilha", "link");
    expect(currentLocation().pathname).toBe("/lista");
    expect(screen.getByRole("status")).toHaveTextContent("52998224725");
    await click("Voltar");
    await click("Voltar");
    expect(screen.getByRole("status")).toHaveTextContent("52998224725");
    await click("Limpar");
    expect(currentLocation().search).toBe("");
  });

  it("senha desconhecida (depois do F5, ou de outra conta) vale busca vazia; endereço antigo com CPF ainda é lido", async () => {
    const first = open("/lista?q=~0123456789abcdef");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    first.unmount();
    const old = open("/lista?q=52998224725");
    expect(screen.getByRole("status")).toHaveTextContent("52998224725");
    old.unmount();
    open();
    await find("52998224725");
    act(forgetTerms);
    await click("Filtrar");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("a lista com prefixo também esconde o termo", async () => {
    open("/lista", "envios.");
    await find("52998224725");
    expect(param("envios.q")).toMatch(HIDDEN);
    expect(screen.getByRole("status")).toHaveTextContent("52998224725");
  });
});
