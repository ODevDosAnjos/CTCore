import { useEffect, useState } from "react";
import type { LastChangeValue } from "@/components/LastChange";
import type { OpeningPeriod } from "@/features/organization/publicData";
import { api, ApiError } from "@/lib/api";
import { notifyPaymentConnection } from "./paymentConnectionEvents";

// Espelham UnitDetail e UnitUpdate do OpenAPI (RF-ORG-04, docs/openapi.yaml). Valores em centavos.
export interface UnitChoice {
  id: string;
  name: string;
  shortName: string;
  city: string | null;
  active: boolean;
  paymentAccount: PaymentAccountState;
}
/** Situação da conexão de pagamentos da unidade (RF-PAG-01); a referência da conta nunca chega ao navegador. */
export type PaymentAccountState = "NOT_CONNECTED" | "CONNECTED" | "DISCONNECTED" | "TOKEN_EXPIRED";
/** Meios online que a unidade liga e desliga (RN-PAG-04a); as chaves são as mesmas das taxas. */
export const ONLINE_KEYS = ["pix", "creditCard", "debitCard", "bankSlip", "automaticDebit"] as const;
export type OnlineKey = (typeof ONLINE_KEYS)[number];
export const FEE_KEYS = ["cash", "pix", "bankSlip", "creditCard", "debitCard", "automaticDebit", "manualPix", "terminalCard", "transfer"] as const;
export type FeeKey = (typeof FEE_KEYS)[number];
export const TEACHER_KEYS = ["announcements", "agendaEdit", "studentContacts", "trialClasses", "studentRecord"] as const;
export type TeacherKey = (typeof TEACHER_KEYS)[number];
/** Pedidos pelo portal que a unidade liga e desliga (RN-MAT-16a); o encerramento não tem chave. */
export const PORTAL_REQUEST_KEYS = ["classChange", "newModality", "planChange"] as const;
export type PortalRequestKey = (typeof PORTAL_REQUEST_KEYS)[number];

/** Os quatro lembretes de cobrança (RN-COB-17); o dia fica guardado mesmo desligado. */
export interface UnitReminders {
  before: { enabled: boolean; days: number };
  due: { enabled: boolean };
  afterFirst: { enabled: boolean; days: number };
  afterSecond: { enabled: boolean; days: number };
}

export interface UnitSettingsData {
  dueDay: number;
  enrollmentFeeEnabled: boolean;
  enrollmentFeeCents: number;
  feesCents: Record<FeeKey, number>;
  pixKey: string | null;
  paymentAccount: PaymentAccountState;
  /** Data da última mudança da conexão e quem conectou (só conectada). */
  paymentAccountAt: string | null;
  paymentAccountBy: string | null;
  reminders: UnitReminders;
  remindersEnabled: boolean;
  remindersHour: number;
  trialLimit: number;
  teacherPermissions: Record<TeacherKey, boolean>;
  directoryEnabled: boolean;
  trialLinkEnabled: boolean;
  selfRegistrationLinkEnabled: boolean;
  portalRequests: Record<PortalRequestKey, boolean>;
  onlineMethods: Record<OnlineKey, boolean>;
  /** RN-PAG-17a: aceitar Pix na chave quando o pagamento online estiver fora. */
  pixKeyFallbackEnabled: boolean;
}
export interface UnitDetail {
  id: string;
  name: string;
  shortName: string;
  postalCode: string | null;
  address: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  email: string | null;
  whatsapp: string | null;
  cnpj: string | null;
  legalName: string | null;
  active: boolean;
  timezone: string;
  settings: UnitSettingsData;
  version: number;
  lastChange: LastChangeValue | null;
  about: string | null;
  instagram: string | null;
  openingHours: OpeningPeriod[];
  coverPhoto: UnitPhoto | null;
  photos: UnitPhoto[];
}
/** Foto da unidade (issue 627): `url` é a URL temporária assinada. */
export interface UnitPhoto {
  id: string;
  url: string;
}
export type UnitUpdate = Omit<UnitDetail, "id" | "shortName" | "active" | "timezone" | "settings" | "version" | "lastChange" | "coverPhoto" | "photos"> & {
  settings: Omit<UnitSettingsData, "paymentAccount" | "paymentAccountAt" | "paymentAccountBy" | "enrollmentFeeCents"> & { enrollmentFeeCents: number | null };
};

export type PhotoApi = ReturnType<typeof useUnitDetail>["photos"];

const photoForm = (photo: Blob) => {
  const form = new FormData();
  form.append("file", photo, "foto.jpg");
  return form;
};

type Status = "loading" | "ready" | "forbidden" | "error";
const statusOf = (e: unknown): Status => (e instanceof ApiError && (e.status === 403 || e.status === 404) ? "forbidden" : "error");

// Leitura e gravação de uma unidade. Erros da gravação sobem (ApiError) para a tela apontar o campo.
export function useUnitDetail(id: string) {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<{ tick: number; id: string; detail?: UnitDetail; status?: Status }>();
  useEffect(() => {
    let alive = true;
    api<UnitDetail>(`/units/${id}`).then(
      (detail) => alive && setDone({ tick, id, detail }),
      (e) => alive && setDone({ tick, id, status: statusOf(e) }),
    );
    return () => {
      alive = false;
    };
  }, [id, tick]);
  const current = done?.tick === tick && done.id === id ? done : undefined;
  const status: Status = !current ? "loading" : current.detail ? "ready" : (current.status ?? "error");
  const apply = async (request: Promise<UnitDetail>) => {
    const detail = await request;
    setDone({ tick, id, detail });
    return detail;
  };
  return {
    status,
    detail: current?.detail,
    retry: () => setTick((n) => n + 1),
    // RNF-15: sem versão explícita vai a lida; "Sobrescrever" manda a versão atual consultada.
    save: async (body: UnitUpdate, version = current?.detail?.version) => {
      const detail = await api<UnitDetail>(`/units/${id}`, { method: "PUT", body, headers: { "If-Match": String(version) } });
      setDone({ tick, id, detail });
      return detail;
    },
    fetchCurrent: () => api<UnitDetail>(`/units/${id}`),
    adopt: (detail: UnitDetail) => setDone({ tick, id, detail }),
    // Conexão de pagamentos (RF-PAG-01): grava na hora e não muda a versão; depois a unidade é lida de novo, sem desmontar o formulário.
    payment: {
      connect: async () => {
        await api(`/units/${id}/payment-connection`, { method: "POST" });
        setDone({ tick, id, detail: await api<UnitDetail>(`/units/${id}`) });
        notifyPaymentConnection();
      },
      disconnect: async (reauthToken: string) => {
        await api(`/units/${id}/payment-connection`, { method: "DELETE", headers: { "X-Reauth-Token": reauthToken } });
        setDone({ tick, id, detail: await api<UnitDetail>(`/units/${id}`) });
        notifyPaymentConnection();
      },
    },
    // Fotos (issue 627): gravam na hora e não mudam a versão; a resposta é a unidade inteira.
    photos: {
      uploadCover: (photo: Blob) => apply(api<UnitDetail>(`/units/${id}/photos/cover`, { method: "PUT", body: photoForm(photo) })),
      removeCover: () => apply(api<UnitDetail>(`/units/${id}/photos/cover`, { method: "DELETE" })),
      add: (photo: Blob) => apply(api<UnitDetail>(`/units/${id}/photos`, { method: "POST", body: photoForm(photo) })),
      remove: (photoId: string) => apply(api<UnitDetail>(`/units/${id}/photos/${photoId}`, { method: "DELETE" })),
    },
  } as const;
}
