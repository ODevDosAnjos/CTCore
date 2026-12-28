import { describe, expect, it } from "vitest";
import { conferir, rotaDe } from "./contrato";

const ID = "00000000-0000-0000-0000-000000000021";
const erro = { code: "NOT_FOUND", message: "m", changed: false, fields: [], traceId: "t" };
const notificacao = { id: ID, type: "PLATFORM_NOTICE", group: "TODAY", createdAt: "2026-08-12T12:00:00Z", readAt: null, refType: null, refId: null, params: { title: "x" }, unitId: null, unitName: null };
const lista = (n: Record<string, unknown>) => conferir("GET", "/notifications", 200, { items: [{ ...notificacao, ...n }], unreadCount: 0, page: 1, size: 25, total: 1 });

describe("conferência de respostas reais contra o contrato (#1194)", () => {
  it("acha a rota mais literal", () => {
    expect(rotaDe("GET", `/students/${ID}`)).toBe("/students/{id}");
    expect(rotaDe("GET", "/students/lookup?cpf=1")).toBe("/students/lookup");
    expect(rotaDe("GET", "/nao-existe")).toBeUndefined();
  });

  it("aceita a resposta do contrato, inclusive nulo permitido e mapa livre", () => {
    expect(lista({})).toEqual([]);
    expect(conferir("GET", `/students/${ID}`, 404, erro)).toEqual([]);
  });

  it("acusa campo a mais, ausente, nulo, tipo, valor e formato, sem repetir por item", () => {
    expect(lista({ novo: 1 })).toEqual(["GET /notifications 200 $.items[].novo: campo fora do contrato"]);
    expect(lista({ id: null })).toEqual(["GET /notifications 200 $.items[].id: nulo não permitido"]);
    expect(lista({ id: "abc" })).toEqual(["GET /notifications 200 $.items[].id: não é uuid"]);
    expect(lista({ type: "OUTRO" })).toEqual(['GET /notifications 200 $.items[].type: valor "OUTRO" fora da lista']);
    expect(lista({ createdAt: "2026-08-12" })).toEqual(["GET /notifications 200 $.items[].createdAt: não é date-time"]);
    expect(conferir("GET", "/notifications", 200, { items: [notificacao, notificacao].map((n) => ({ ...n, id: 1 })), unreadCount: "0", page: 1, size: 25, total: 2 })).toEqual([
      "GET /notifications 200 $.items[].id: esperado string",
      "GET /notifications 200 $.unreadCount: esperado integer",
    ]);
    expect(conferir("GET", "/notifications", 200, { items: [], page: 1, size: 25, total: 0 })).toEqual(["GET /notifications 200 $.unreadCount: obrigatório ausente"]);
  });

  it("acusa rota e status fora do contrato e corpo que faltou; 400 vale em rota com identificador", () => {
    expect(conferir("GET", "/nao-existe", 200, {})).toEqual(["GET /nao-existe 200: rota fora do contrato"]);
    expect(conferir("GET", "/notifications", 418, erro)).toEqual(["GET /notifications 418: status não declarado"]);
    expect(conferir("GET", "/notifications", 200, undefined)).toEqual(["GET /notifications 200: o contrato promete JSON e não veio"]);
    expect(conferir("GET", "/portal/students/abc/requests", 400, erro)).toEqual([]);
  });
});
