import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";

// Espelham PixInstructions, PixBatchInstructions e PaymentProofSent do OpenAPI (RF-COB-05, RF-POR-05).
/** Contato da unidade (RN-PAG-17a), nunca o da pessoa. */
export interface UnitContact {
  phone: string | null;
  email: string | null;
}
export interface PixInstructions {
  pixKey: string;
  amountCents: number;
  unit: string;
  /** RN-PAG-01a: falso na unidade sem pagamento online. */
  onlineUsed?: boolean;
  /** Só ao pagar várias juntas: as cobranças que somam `amountCents`. */
  charges?: { chargeId: string; studentName: string; amountCents: number; dueOn: string }[];
}
// Com a unidade desconectada e a chave 17a desligada, `pixKey` vem nula e `contact` traz o contato da unidade.
interface SingleInstructions extends Omit<PixInstructions, "pixKey"> {
  chargeId: string;
  dueOn: string;
  pixKey: string | null;
  contact: UnitContact | null;
}
interface BatchInstructions {
  pixKey: string | null;
  contact: UnitContact | null;
  totalCents: number;
  unit: string;
  charges: NonNullable<PixInstructions["charges"]>;
}
type Sent = { id: string; chargeId: string; status: "PENDING"; sentAt: string };

export type PixInstructionsState =
  | { status: "loading" }
  | { status: "ready"; data: PixInstructions }
  | { status: "unavailable"; unit: string; contact: UnitContact | null }
  | { status: "noKey" | "badSelection" | "notPayable" | "forbidden" | "notFound" | "error" };

// Chave Pix da unidade para pagar uma cobrança (rota dela) ou várias juntas (D2 da #92). 422 é unidade sem chave (ou seleção inválida); 409, cobrança que não está mais aberta.
export function usePixInstructions(chargeIds: string[]) {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<{ key: string; state: PixInstructionsState }>();
  const ids = chargeIds.join(",");
  const key = `${ids}|${tick}`;
  useEffect(() => {
    let alive = true;
    const request: Promise<Omit<PixInstructions, "pixKey"> & { pixKey: string | null; contact: UnitContact | null }> =
      chargeIds.length === 1
        ? api<SingleInstructions>(`/portal/charges/${chargeIds[0]}/pix-instructions`)
        : api<BatchInstructions>(`/portal/charges/pix-instructions?ids=${ids}`).then((b) => ({ pixKey: b.pixKey, contact: b.contact, amountCents: b.totalCents, unit: b.unit, charges: b.charges }));
    request.then(
      ({ pixKey, contact, ...rest }) => alive && setDone({ key, state: pixKey === null ? { status: "unavailable", unit: rest.unit, contact } : { status: "ready", data: { ...rest, pixKey } } }),
      (e) => {
        const status = e instanceof ApiError ? e.status : 0;
        const selection = e instanceof ApiError && e.fields.some((f) => f.field === "ids" || f.field === "chargeIds");
        const state = status === 422 ? (selection ? "badSelection" : "noKey") : status === 409 ? "notPayable" : status === 403 ? "forbidden" : status === 404 ? "notFound" : "error";
        if (alive) setDone({ key, state: { status: state } });
      },
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ids` e `key` resumem `chargeIds`
  }, [ids, key]);
  const state: PixInstructionsState = done?.key === key ? done.state : { status: "loading" };
  return { state, reload: () => setTick((n) => n + 1) };
}

// Um arquivo para uma ou várias cobranças; com várias, um comprovante por cobrança (tudo ou nada).
export function sendProof(chargeIds: string[], file: File) {
  const body = new FormData();
  body.append("file", file);
  if (chargeIds.length === 1) return api<Sent>(`/portal/charges/${chargeIds[0]}/proof`, { method: "POST", body });
  for (const id of chargeIds) body.append("chargeIds", id);
  return api<Sent[]>("/portal/charges/proof", { method: "POST", body });
}

export type PixKeyType = "CNPJ" | "CPF" | "EMAIL" | "PHONE" | "RANDOM";
// D5 da #497: a API não devolve o tipo da chave; ele sai do formato. 11 dígitos ambíguos valem CPF.
export function pixKeyType(key: string): PixKeyType {
  const digits = key.replace(/\D/g, "");
  if (key.includes("@")) return "EMAIL";
  if (/^[\d.\-/\s]+$/.test(key) && digits.length === 14) return "CNPJ";
  if (/^[\d.\-\s]+$/.test(key) && digits.length === 11) return "CPF";
  if (/^\+?[\d()\s-]+$/.test(key) && digits.length >= 10) return "PHONE";
  return "RANDOM";
}
