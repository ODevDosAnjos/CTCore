export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public fields: { field: string; message: string }[] = [],
    public traceId?: string,
  ) {
    super(code);
  }
}

let onSessionReplaced: (() => void) | undefined;
/** RN-ACE-23: o SessionProvider é avisado quando qualquer resposta traz SESSION_REPLACED. */
export function setSessionReplacedHandler(fn: (() => void) | undefined) {
  onSessionReplaced = fn;
}

/** Avisado quando a sessão venceu (401 UNAUTHENTICATED); devolve se há uma tela com sessão para receber o login por cima. */
let onSessionExpired: (() => boolean) | undefined;
/** Só existe com o login por cima: as leituras que esperam por ele, uma por caminho com a consulta. */
let waiting: Map<string, (again: boolean) => void> | undefined;
/** Quantas vezes a sessão voltou: o 401 de um pedido anterior à volta não é sessão vencida. */
let renewals = 0;
/** Issue 1192 (RN-ACE-19): o `RequireSession` mostra o login por cima da tela, sem desmontá-la. */
export function setSessionExpiredHandler(fn: (() => boolean) | undefined) {
  onSessionExpired = fn;
  if (!fn) endExpired(false);
}
function expire(): boolean {
  if (!waiting && onSessionExpired?.()) waiting = new Map();
  return !!waiting;
}
/** O login por cima acabou: a mesma pessoa voltou (`again`, as leituras seguem) ou a tela foi descartada (falham sem ir à rede). */
export function endExpired(again: boolean) {
  const ended = waiting;
  if (!ended) return;
  waiting = undefined;
  if (again) renewals++;
  ended.forEach((done) => done(again));
}
/** Espera o login. A leitura nova do mesmo caminho solta a anterior: a consulta de minuto em minuto não se acumula. */
const turn = (path: string) =>
  new Promise<boolean>((done) => {
    waiting?.get(path)?.(false);
    waiting?.set(path, done);
  });

let onReadOnly: (() => void) | undefined;
/** RF-ASS-05: a moldura é avisada quando o servidor recusa uma escrita com SUBSCRIPTION_READ_ONLY (a situação mudou com a tela aberta). */
export function setReadOnlyHandler(fn: (() => void) | undefined) {
  onReadOnly = fn;
}

/** RN-ACE-32: a moldura relê as permissões quando o servidor recusa uma escrita com 403 (o que estava liberado pode ter mudado) ou qualquer chamada de função desligada (RN-ORG-18). */
let onWriteForbidden: (() => void) | undefined;
export function setWriteForbiddenHandler(fn: (() => void) | undefined) {
  onWriteForbidden = fn;
}

/** RN-PNL-03 (modo suporte): `reason` pede o motivo da escrita (null: a pessoa desistiu); `denied` avisa que não há liberação valendo. */
export type SupportHandler = { reason: () => Promise<string | null>; denied: () => void };
let support: SupportHandler | undefined;
/** A prévia (POST que só calcula) é refeita a cada mudança do formulário: o motivo dado para ela vale enquanto durar o modo suporte. */
const previewReasons = new Map<string, string>();
export function setSupportHandler(handler: SupportHandler | undefined) {
  support = handler;
  previewReasons.clear();
}

let onWriteDone:(() => void) | undefined;
/** Escrita (método diferente de GET) concluída com sucesso: o cache de consultas é invalidado. */
export function setWriteDoneHandler(fn: (() => void) | undefined) {
  onWriteDone = fn;
}

/** RNF-61: só leitura é tentada de novo, e desiste depois de `timeoutMs`. O teste zera as esperas (`test/setup.ts`). */
export const retryPolicy = { timeoutMs: 20_000, delaysMs: [1000, 3000] };
export const PASSING = ["NETWORK", "TIMEOUT", "SERVER_DOWN"];

/** Como está o servidor para as leituras; a tela cheia de sistema (`SystemGate`) acompanha. */
export type Connection = "ok" | "offline" | "down";
let connection: Connection = "ok";
const listeners = new Set<() => void>();
export const getConnection = () => connection;
export function setConnection(next: Connection) {
  if (next === connection) return;
  connection = next;
  listeners.forEach((l) => l());
}
export function subscribeConnection(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const cookie = (name: string) =>
  document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** Códigos de regra geral: `fields` traz a frase do erro. Os códigos próprios levam nomes, ids e contagens, que a tela usa como dado. */
const WORDED = ["VALIDATION_ERROR", "UNPROCESSABLE", "CONFLICT"];
const SHORT: Record<string, string> = { obrigatório: "Campo obrigatório.", inválido: "Valor inválido." };
/** Mensagem do servidor ("já existe recesso neste período") como frase na tela: maiúscula e ponto. Dado gravado, código e número não mudam. */
export function sentence({ field, message }: { field: string; message: string }): string {
  // Nome de turma e de aluno, sozinho ou abrindo a frase ("<nome>: já está no último nível", nas linhas de um lote).
  if (field === "class" || field === "student" || (field.endsWith("]") && message.includes(": "))) return message;
  if (!/^\p{Ll}/u.test(message) || !(message.includes(" ") || /^\p{L}+$/u.test(message))) return message;
  return SHORT[message] ?? message[0].toUpperCase() + message.slice(1) + (/[.!?…]$/.test(message) ? "" : ".");
}

async function failure(res: Response): Promise<ApiError> {
  const err = (await res.json().catch(() => null)) ?? {};
  if (err.code === "SESSION_REPLACED") onSessionReplaced?.();
  if (err.code === "SUBSCRIPTION_READ_ONLY") onReadOnly?.();
  if (err.code === "SUPPORT_ACCESS_REQUIRED") support?.denied();
  // 502, 503 ou 504 sem o corpo da API: quem respondeu foi a hospedagem, o servidor está fora.
  const code = err.code ?? ([502, 503, 504].includes(res.status) ? "SERVER_DOWN" : "INTERNAL_ERROR");
  const fields: ApiError["fields"] = WORDED.includes(code) ? (err.fields ?? []).map((f: ApiError["fields"][number]) => ({ ...f, message: sentence(f) })) : (err.fields ?? []);
  return new ApiError(res.status, code, fields, err.traceId ?? res.headers.get("X-Trace-Id") ?? undefined);
}

/** `fetch` em `/api/v1` que lança ApiError; qualquer resposta da API mostra que o servidor voltou. */
async function request(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, { ...init, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "NETWORK");
  }
  const error = res.ok ? undefined : await failure(res);
  if (error?.status === 403 && ((init.method ?? "GET") !== "GET" || error.code === "FUNCTION_DISABLED")) onWriteForbidden?.();
  if (error?.code !== "SERVER_DOWN") setConnection("ok");
  if (error) throw error;
  return res;
}

/** Leitura com tempo máximo e nova tentativa na falha passageira; ao desistir, avisa o estado de conexão. */
async function read<T>(path: string, init: RequestInit, parse: (res: Response) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; ) {
    if (waiting && !(await turn(path))) throw new ApiError(401, "UNAUTHENTICATED");
    const sent = renewals;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), retryPolicy.timeoutMs);
    try {
      return await parse(await request(path, { ...init, signal: abort.signal }));
    } catch (e) {
      // O tempo esgotado aborta o pedido ou a leitura do corpo; TypeError é a conexão caindo no meio do corpo.
      const error = abort.signal.aborted ? new ApiError(0, "TIMEOUT") : e instanceof TypeError ? new ApiError(0, "NETWORK") : e;
      if (error instanceof ApiError && error.code === "UNAUTHENTICATED" && (renewals !== sent || expire())) continue;
      if (!(error instanceof ApiError) || !PASSING.includes(error.code)) throw error;
      if (attempt >= retryPolicy.delaysMs.length) {
        setConnection(navigator.onLine === false ? "offline" : "down");
        throw error;
      }
      await new Promise((done) => setTimeout(done, retryPolicy.delaysMs[attempt++]));
    } finally {
      clearTimeout(timer);
    }
  }
}

/** GET de arquivo (ex.: PDF do recibo) com a sessão; devolve o Blob ou lança ApiError como `api`. */
export async function apiBlob(path: string): Promise<Blob> {
  return read(path, {}, (res) => res.blob());
}

async function body<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const text = await res.text(); // 202 sem corpo (ex.: pedido de troca de e-mail) também é sucesso
  return (text ? JSON.parse(text) : undefined) as T;
}

function csrf(headers: Record<string, string>) {
  const xsrf = cookie("XSRF-TOKEN");
  if (xsrf) headers["X-XSRF-TOKEN"] = decodeURIComponent(xsrf);
  return headers;
}

/** Chama `/api/v1`; devolve o JSON ou lança ApiError (status 0 com a rede fora). POST/PUT/PATCH/DELETE levam o token CSRF e nunca são repetidos. FormData segue como está (multipart). */
export async function api<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string>; readOnly?: boolean } = {}): Promise<T> {
  const method = init.method ?? "GET";
  const headers: Record<string, string> = { ...init.headers };
  const form = init.body instanceof FormData;
  if (init.body !== undefined && !form) headers["Content-Type"] = "application/json";
  if (method !== "GET") csrf(headers);
  const options: RequestInit = {
    method,
    headers,
    body: init.body === undefined ? undefined : form ? (init.body as FormData) : JSON.stringify(init.body),
  };
  if (method === "GET") return read(path, options, (res) => body<T>(res));
  const sent = renewals;
  const send = (reason?: string) => request(path, reason ? { ...options, headers: { ...headers, "X-Support-Reason": encodeURIComponent(reason) } } : options);
  // Modo suporte: o servidor recusa a escrita sem motivo, sem gravar nada; com o motivo, o mesmo pedido vai de novo.
  const withReason = async (e: unknown) => {
    const reason = e instanceof ApiError && e.code === "SUPPORT_REASON_REQUIRED" ? await support?.reason() : null;
    if (!reason) throw e;
    if (path.endsWith("/preview")) previewReasons.set(path, reason);
    return send(reason);
  };
  const res = await send(previewReasons.get(path)).catch(withReason).catch((e: unknown) => {
    // Sessão vencida pede o login, mas a gravação falha: quem decide salvar de novo é a pessoa.
    if (e instanceof ApiError && e.code === "UNAUTHENTICATED" && renewals === sent) expire();
    throw e;
  });
  // `readOnly`: POST que só calcula. Sem isto, a prévia guardada em consulta invalida a si mesma e se refaz sem parar.
  if (!init.readOnly) onWriteDone?.();
  return body<T>(res);
}

/** Confere a sessão na volta à aba: uma tentativa só, sem esperar o login e sem abrir a tela de conexão. Nada quando não deu para saber ou a sessão venceu. */
export async function peekSession<T>(): Promise<T | undefined> {
  const sent = renewals;
  try {
    return (await (await request("/auth/session", {})).json()) as T;
  } catch (e) {
    if (e instanceof ApiError && e.code === "UNAUTHENTICATED" && renewals === sent) expire();
    return undefined;
  }
}

/** RNF-61: registra a tela que quebrou e devolve o `traceId` do registro. Fora de `api()` para não invalidar o cache. */
export async function reportClientError(screen: string, error: string): Promise<string | undefined> {
  try {
    const res = await request("/client-errors", {
      method: "POST",
      headers: csrf({ "Content-Type": "application/json" }),
      body: JSON.stringify({ screen, error }),
    });
    return res.headers.get("X-Trace-Id") ?? undefined;
  } catch {
    return undefined; // sem registro, a tela fica sem código
  }
}
