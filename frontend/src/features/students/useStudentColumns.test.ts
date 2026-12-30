import { act, renderHook } from "@testing-library/react";
import { useStudentColumns } from "./useStudentColumns";

const KEY = "ctcore.studentColumns.acc";

afterEach(() => localStorage.clear());

describe("useStudentColumns (issue 899)", () => {
  it("sem escolha guardada abre com o padrão: Modalidades e Faixa, Situação, Financeiro, Idade", () => {
    const { result } = renderHook(() => useStudentColumns("acc"));
    expect(result.current.visible).toEqual(["modalities", "status", "financial", "age"]);
  });

  it("escolha guardada com as colunas antigas 'graduation' e 'unit' é lida sem elas e sem erro", () => {
    localStorage.setItem(KEY, JSON.stringify(["graduation", "unit", "age", "class"]));
    const { result } = renderHook(() => useStudentColumns("acc"));
    expect(result.current.visible).toEqual(["class", "age"]);
  });

  it("valor guardado inválido cai no padrão; ligar Turma guarda a escolha", () => {
    localStorage.setItem(KEY, "{nao-json");
    const { result } = renderHook(() => useStudentColumns("acc"));
    expect(result.current.visible).toContain("modalities");
    act(() => result.current.toggle("class"));
    expect(result.current.visible).toEqual(["modalities", "class", "status", "financial", "age"]);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toContain("class");
  });
});
