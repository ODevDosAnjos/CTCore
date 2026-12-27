import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import "@/i18n";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { server } from "@/mocks/server";
import { retryPolicy, setConnection } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { resetMockSession, setAnonymousCode, setScenarios } from "@/mocks/handlers";
import { setDevicePrefersDark } from "./device";

retryPolicy.delaysMs = [0, 0]; // as novas tentativas de leitura continuam, sem esperar

// Muitos testes trocam só `/auth/session`, sem entrar no servidor simulado: o 401 dele não é sessão vencida. O teste que quer a sessão vencida responde `UNAUTHENTICATED` por conta própria.
setAnonymousCode("NO_MOCK_LOGIN");

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => setDevicePrefersDark(false));
afterEach(() => {
  cleanup(); // desmonta antes de esvaziar o cache: uma tela montada recriaria a consulta
  queryClient.clear();
  setConnection("ok");
  server.resetHandlers();
  setScenarios(false);
  resetMockSession();
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
});
afterAll(() => server.close());

// O fetch do Node nao aceita caminho relativo; no navegador ele e resolvido contra a pagina.
const nodeFetch = globalThis.fetch;
globalThis.fetch = ((input, init) => nodeFetch(typeof input === "string" && input.startsWith("/") ? new URL(input, window.location.origin) : input, init)) as typeof fetch;

// A primeira renderizacao com cobertura e lenta; findBy espera mais que o 1 s padrao (e a suíte roda junto do verify do back-end).

configure({ asyncUtilTimeout: 10000 });
