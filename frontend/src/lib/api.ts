export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public fields: { field: string; message: string }[] = [],
  ) {
    super(code);
  }
}

let onSessionReplaced: (() => void) | undefined;
/** RN-ACE-23: o SessionProvider é avisado quando qualquer resposta traz SESSION_REPLACED. */
export function setSessionReplacedHandler(fn: (() => void) | undefined) {
  onSessionReplaced = fn;
}

let onReadOnly: (() => void) | undefined;
/** RF-ASS-05: a moldura é avisada quando o servidor recusa uma escrita com SUBSCRIPTION_READ_ONLY (a situação mudou com a tela aberta). */
export function setReadOnlyHandler(fn: (() => void) | undefined) {
  onReadOnly = fn;
}

let onWriteDone:(() => void) | undefined;
/** Escrita (método diferente de GET) concluída com sucesso: o cache de consultas é invalidado. */
export function setWriteDoneHandler(fn: (() => void) | undefined) {
  onWriteDone = fn;
}

const cookie = (name: string) =>
  document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

async function failure(res: Response): Promise<ApiError> {
  const err = await res.json().catch(() => ({}));
  if (err.code === "SESSION_REPLACED") onSessionReplaced?.();
  if (err.code === "SUBSCRIPTION_READ_ONLY") onReadOnly?.();
  return new ApiError(res.status, err.code ?? "INTERNAL_ERROR", err.fields ?? []);
}

/** GET de arquivo (ex.: PDF do recibo) com a sessão; devolve o Blob ou lança ApiError como `api`. */
export async function apiBlob(path: string): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, { credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "NETWORK");
  }
  if (!res.ok) throw await failure(res);
  return res.blob();
}

/** Chama `/api/v1`; devolve o JSON ou lança ApiError (status 0 com a rede fora). POST/PUT/PATCH/DELETE levam o token CSRF. FormData segue como está (multipart). */
export async function api<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const method = init.method ?? "GET";
  const headers: Record<string, string> = { ...init.headers };
  const form = init.body instanceof FormData;
  if (init.body !== undefined && !form) headers["Content-Type"] = "application/json";
  if (method !== "GET") {
    const xsrf = cookie("XSRF-TOKEN");
    if (xsrf) headers["X-XSRF-TOKEN"] = decodeURIComponent(xsrf);
  }
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      headers,
      credentials: "same-origin",
      body: init.body === undefined ? undefined : form ? (init.body as FormData) : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, "NETWORK");
  }
  if (!res.ok) throw await failure(res);
  if (method !== "GET") onWriteDone?.();
  if (res.status === 204) return undefined as T;
  const text = await res.text(); // 202 sem corpo (ex.: pedido de troca de e-mail) também é sucesso
  return (text ? JSON.parse(text) : undefined) as T;
}
