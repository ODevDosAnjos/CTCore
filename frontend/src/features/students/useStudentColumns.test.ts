import { act, renderHook } from "@testing-library/react";
import { useStudentColumns } from "./useStudentColumns";

const KEY = "ctcore.studentColumns.acc";

afterEach(() => localStorage.clear());

describe("useStudentColumns (issue 899)", () => {
  it("sem escolha guardada abre com o padrão: Modalidades e Faixa, Situação, Financeiro, Idade e Unidade (que a página só mostra em Todas as unidades)", () => {
    const { result } = renderHook(() => useStudentColumns("acc"));
    expect(result.current.visible).toEqual(["modalities", "status", "financial", "age", "unit"]);
  });

  it("escolha guardada com a coluna antiga 'graduation' é lida sem ela e sem erro", () => {
    localStorage.setItem(KEY, JSON.stringify(["graduation", "age", "class"]));
    const { result } = renderHook(() => useStudentColumns("acc"));
    expect(result.current.visible).toEqual(["class", "age"]);
  });

  it("valor guardado inválido cai no padrão; ligar Turma guarda a escolha", () => {
    localStorage.setItem(KEY, "{nao-json");
    const { result } = renderHook(() => useStudentColumns("acc"));
    expect(result.current.visible).toContain("modalities");
    act(() => result.current.toggle("class"));
    expect(result.current.visible).toEqual(["modalities", "class", "status", "financial", "age", "unit"]);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toContain("class");
  });
});
