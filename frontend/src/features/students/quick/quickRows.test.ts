import { duplicateOfRow, emptyRow, isMinorRow, maskBirth, matchOption, MAX_ROWS, parseBirth, pasteCells, rowErrors, toPayload, withValue } from "./quickRows";

const today = new Date(2026, 9, 29);
let key = 100;
const next = () => ++key;

describe("grade do cadastro rápido (RF-MAT-06)", () => {
  it("CA4: nascimento em dd/mm/aaaa ou aaaa-mm-dd, só no passado e existente", () => {
    expect(parseBirth("5/3/2000", today)).toBe("2000-03-05");
    expect(parseBirth("2000-03-05", today)).toBe("2000-03-05");
    for (const bad of ["31/02/2000", "29/10/2026", "2000", "abc", ""]) expect(parseBirth(bad, today)).toBeNull();
  });

  it("CA13: responsável exigido só para menor; 18 anos hoje já é adulto e não envia responsável", () => {
    const minor = { ...emptyRow(1), name: "Teo", birthDate: "30/10/2008" };
    const adult = { ...minor, birthDate: "29/10/2008", guardianName: "Rui", guardianPhone: "(92) 99123-4567" };
    expect(isMinorRow(minor, today)).toBe(true);
    expect(rowErrors(minor, {}, today)).toEqual({ guardianName: "required", guardianPhone: "required" });
    expect(rowErrors(adult, {}, today)).toEqual({});
    expect(toPayload(adult, {}, today)).not.toHaveProperty("guardianName", "Rui");
  });

  it("CA12: colar preenche a partir da célula, cria linhas e não limpa turma e plano colados", () => {
    const { rows, changed, overflow } = pasteCells([emptyRow(1)], 0, "name", "Ana\t01/02/1990\t92991234567\r\nBia\t02/02/1991\t\t\t\t\tJiu-Jitsu\tAdulto\tLivre\r\n", next);
    expect(rows).toHaveLength(2);
    expect(changed).toHaveLength(2);
    expect(overflow).toBe(false);
    expect(rows[0]).toMatchObject({ name: "Ana", phone: "(92) 99123-4567" });
    expect(rows[1]).toMatchObject({ modalityId: "Jiu-Jitsu", classId: "Adulto", planId: "Livre" });
  });

  it("CA12: passa de 200, preenche 200 e avisa", () => {
    const text = Array.from({ length: 205 }, (_, i) => `Aluno ${i}`).join("\n");
    const { rows, overflow } = pasteCells([emptyRow(1)], 0, "name", text, next);
    expect(rows).toHaveLength(MAX_ROWS);
    expect(overflow).toBe(true);
  });

  it("lista por nome sem acento; não achado e matrícula incompleta viram erro; trocar a modalidade limpa turma e plano", () => {
    expect(matchOption("judo infantil", [{ id: "1", name: "Judô Infantil" }])?.id).toBe("1");
    const row = { ...emptyRow(1), name: "Ana", birthDate: "01/02/1990", modalityId: "Xadrez" };
    expect(rowErrors(row, {}, today)).toEqual({ modalityId: "notFound", classId: "allOrNothing", planId: "allOrNothing" });
    expect(withValue({ ...row, classId: "c", planId: "p" }, "modalityId", "m")).toMatchObject({ classId: "", planId: "" });
  });

  it("#1281: a confirmação da faixa etária vai no corpo e cai ao mudar nascimento, modalidade ou turma", () => {
    const ageConfirmation = { classId: "c", studentAge: 36, minAge: 4, maxAge: 12 };
    const row = { ...emptyRow(1), name: "Ana", birthDate: "01/02/1990", modalityId: "m", classId: "c", planId: "p", ageConfirmation };
    expect(toPayload(row, { modalityId: "m", classId: "c", planId: "p" }, today).ageConfirmation).toEqual(ageConfirmation);
    for (const [column, value] of [["birthDate", "01/02/1991"], ["modalityId", "x"], ["classId", "x"]] as const) expect(withValue(row, column, value).ageConfirmation).toBeUndefined();
    expect(withValue(row, "phone", "92991234567").ageConfirmation).toEqual(ageConfirmation);
  });

  it("repetido no lote: nome sem acento e nascimento iguais a uma linha anterior", () => {
    const a = { ...emptyRow(1), name: "João", birthDate: "01/02/1990" };
    const rows = [a, { ...a, key: 2, name: "joao", birthDate: "1990-02-01" }];
    expect(duplicateOfRow(rows, 1, today)).toBe(0);
    expect(duplicateOfRow(rows, 0, today)).toBeUndefined();
  });
});

it("máscara do nascimento acompanha a digitação dígito a dígito e deixa o formato manual como está", () => {
  let text = "";
  for (const ch of "05031990") text = maskBirth(text + ch);
  expect(text).toBe("05/03/1990");
  expect(maskBirth("5/3/2000")).toBe("5/3/2000");
});
