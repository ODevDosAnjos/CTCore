import { HttpResponse, http, type JsonBodyType } from "msw";
import { setupWorker } from "msw/browser";
import { queryClient } from "@/lib/queryClient";
import { addMockUnit, blockMockOverdue, handlers, restoreMockLogin, setScenarios } from "./handlers";

export const worker = setupWorker(...handlers);

type Override = { method: "get" | "post" | "put" | "patch" | "delete"; path: string; status: number; body: JsonBodyType };

declare global {
  interface Window {
    __mswQueue?: Override[];
    __mswOverride?: (spec: Override) => void;
    __mswReset?: () => void;
    __queryDropInactive?: () => void;
    __mswBlockOverdue?: () => void;
    __mswAddUnit?: (name: string) => string;
    __mswTermo?: (pending: { id: string; name: string }[], term: { version: number; body: string }, imageUse: { version: number; body: string }) => void;
  }
}

// Gancho do e2e (só em dev com MSW, ver main.tsx): troca a resposta de um endpoint por teste, sem mexer nos handlers padrão.
export function installE2eHook(w: typeof worker) {
  restoreMockLogin();
  const override = ({ method, path, status, body }: Override) => w.use(http[method](`/api/v1${path}`, () => HttpResponse.json(body, { status })));
  window.__mswOverride = override;
  window.__mswReset = () => w.resetHandlers();
  // Teste visual: o caso troca respostas depois do login e sai da moldura para relê-las; o que o cache guardou das telas que saíram tem de ir embora.
  window.__queryDropInactive = () => queryClient.removeQueries({ type: "inactive" });
  // Teste visual (#494): termos pendentes com texto e versão do canvas; cada aceite tira o aluno da lista.
  window.__mswTermo = (kids, term, imageUse) => {
    let left = kids;
    w.use(
      http.get("/api/v1/portal/term", () => HttpResponse.json(left.map((k) => ({ ...k, term, imageUse: { ...imageUse, granted: false } })))),
      http.post("/api/v1/portal/students/:id/term-acceptance", ({ params }) => {
        left = left.filter((k) => k.id !== params.id);
        return HttpResponse.json({ studentId: params.id, version: term.version, imageUse: false }, { status: 201 });
      }),
    );
  };
  // Issue 1268: a tela não cria unidade; o e2e que ainda precisa de uma segunda (alcance e transferência) a põe aqui.
  window.__mswAddUnit = addMockUnit;
  // Issue 111: liga o cenário (há mensalidade em atraso) e bloqueia. Chamar antes do login, porque o cenário reinicia a sessão simulada.
  window.__mswBlockOverdue = () => {
    setScenarios(true);
    blockMockOverdue();
  };
  window.__mswQueue?.forEach(override);
}
