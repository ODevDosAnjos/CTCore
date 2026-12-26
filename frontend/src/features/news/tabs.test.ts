import { newsTabs } from "./tabs";

describe("newsTabs", () => {
  it("CA3: sem Sugestões ligada, nenhum perfil a recebe", () => {
    for (const role of ["COORDINATOR", "ADMINISTRATOR", "TEACHER", "STUDENT", "GUARDIAN", undefined]) {
      expect(newsTabs(role, { suggestions: false })).toEqual(["novidades", "em-breve"]);
    }
  });

  it("CA3: ligada, só Coordenador e Administrador a recebem", () => {
    expect(newsTabs("COORDINATOR", { suggestions: true })).toContain("sugestoes");
    expect(newsTabs("ADMINISTRATOR", { suggestions: true })).toContain("sugestoes");
    for (const role of ["TEACHER", "STUDENT", "GUARDIAN"]) expect(newsTabs(role, { suggestions: true })).not.toContain("sugestoes");
  });
});
