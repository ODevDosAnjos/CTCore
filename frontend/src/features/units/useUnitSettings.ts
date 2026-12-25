import type { LastChangeValue } from "@/components/LastChange";
import type { OpeningPeriod } from "@/features/organization/publicData";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import { notifyPaymentConnection } from "./paymentConnectionEvents";

// Espelham UnitDetail e UnitUpdate do OpenAPI (RF-ORG-04, docs/openapi.yaml). Valores em centavos.
export interface UnitChoice {
  id: string;
  name: string;
  city: string | null;
  active: boolean;
  paymentAccount: PaymentAccountState;
}
/** Situação da conexão de pagamentos da unidade (RF-PAG-01); a referência da conta nunca chega ao navegador. */
export type PaymentAccountState = "NOT_CONNECTED" | "CONNECTED" | "DISCONNECTED" | "TOKEN_EXPIRED" | "NOT_USED";
/** A escolha da unidade (RN-PAG-01a): a conta padrão da organização, outra conta ou nenhuma. */
export type PaymentChoice = "DEFAULT" | "ACCOUNT" | "NONE";
/** Meios online que a unidade liga e desliga na tela (RN-PAG-04a). */
export const ONLINE_KEYS = ["pix", "creditCard", "debitCard", "bankSlip"] as const;
export type OnlineKey = (typeof ONLINE_KEYS)[number];
export const TEACHER_KEYS = ["agendaEdit", "studentContacts", "trialClasses", "studentRecord"] as const;
export type TeacherKey = (typeof TEACHER_KEYS)[number];
/** As chaves com tela: aula experimental é de Atualizações (issue 921, D5). A ordem de TEACHER_KEYS é a do servidor. */
export const VISIBLE_TEACHER_KEYS = TEACHER_KEYS.filter((k) => k !== "trialClasses");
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
  pixKey: string | null;
  paymentAccount: PaymentAccountState;
  /** Data da última mudança da conexão e quem conectou (só conectada). */
  paymentAccountAt: string | null;
  paymentAccountBy: string | null;
  paymentChoice: PaymentChoice;
  paymentAccountId: string | null;
  paymentAccountName: string | null;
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
  postalCode: string | null;
  address: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  email: string | null;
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
export type UnitUpdate = Omit<UnitDetail, "id" | "active" | "timezone" | "settings" | "version" | "lastChange" | "coverPhoto" | "photos"> & {
  settings: Omit<UnitSettingsData, "paymentAccount" | "paymentAccountAt" | "paymentAccountBy" | "paymentChoice" | "paymentAccountId" | "paymentAccountName" | "enrollmentFeeCents"> & { enrollmentFeeCents: number | null };
};

export type PhotoApi = ReturnType<typeof useUnitDetail>["photos"];

const photoForm = (photo: Blob) => {
  const form = new FormData();
  form.append("file", photo, "foto.jpg");
  return form;
};

type Status = "loading" | "ready" | "forbidden" | "error";

export function useUnitDetail(id: string) {
  const q = useApiQuery<UnitDetail>(`/units/${id}`);
  // 404 também vira "sem permissão" (a unidade fora do alcance não se distingue de uma que não existe).
  const status: Status = q.status === "ready" ? "ready" : q.status === "forbidden" || q.status === "notFound" ? "forbidden" : q.status === "loading" || q.status === "idle" ? "loading" : "error";
  const apply = async (request: Promise<UnitDetail>) => {
    const detail = await request;
    q.setData(() => detail);
    return detail;
  };
  return {
    status,
    detail: q.data,
    retry: q.reload,
    save: async (body: UnitUpdate, version = q.data?.version) => apply(api<UnitDetail>(`/units/${id}`, { method: "PUT", body, headers: { "If-Match": String(version) } })),
    fetchCurrent: () => api<UnitDetail>(`/units/${id}`),
    adopt: (detail: UnitDetail) => q.setData(() => detail),
    assignAccount: async (choice: PaymentChoice, accountId?: string) => {
      await api(`/units/${id}/payment-account`, { method: "PUT", body: { choice, accountId } });
      await q.refresh();
      notifyPaymentConnection();
    },
    photos: {
      uploadCover: (photo: Blob) => apply(api<UnitDetail>(`/units/${id}/photos/cover`, { method: "PUT", body: photoForm(photo) })),
      removeCover: () => apply(api<UnitDetail>(`/units/${id}/photos/cover`, { method: "DELETE" })),
      add: (photo: Blob) => apply(api<UnitDetail>(`/units/${id}/photos`, { method: "POST", body: photoForm(photo) })),
      remove: (photoId: string) => apply(api<UnitDetail>(`/units/${id}/photos/${photoId}`, { method: "DELETE" })),
    },
  } as const;
}
