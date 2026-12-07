// Espelha AnnouncementItem, AnnouncementList e AnnouncementType do OpenAPI (RF-COM-01).
// RN-COM-04: a ordem é a dos chips e do filtro (issue 658: "Aula avulsa" e "Outro").
export const ANNOUNCEMENT_TYPES = ["CANCELED_CLASS", "EXTRA_CLASS", "TEACHER_CHANGE", "SCHEDULE_CHANGE", "NO_CLASS_DAY", "GENERAL", "OTHER"] as const;
export type AnnouncementType = (typeof ANNOUNCEMENT_TYPES)[number];

export interface AnnouncementItem {
  id: string;
  date: string;
  target: { kind: "CLASS" | "CLASSES" | "MODALITY" | "UNIT" | "ORGANIZATION"; id: string | null; name: string | null };
  title: string;
  type: AnnouncementType;
  /** Nulo no aviso automático do sistema (RNF-46): a tela escreve "Sistema". */
  author: string | null;
  status: "SCHEDULED" | "SENT";
  recipients: number | null;
  reads: number;
  /** Data (AAAA-MM-DD) até a qual fica fixado no portal; nulo sem fixação. */
  pinnedUntil: string | null;
  /** Só no agendado: pessoas que receberiam hoje; nulo no enviado. */
  estimatedRecipients: number | null;
}

// Espelha AnnouncementDailyLimit do OpenAPI (RN-COM-07): `organization` só vem para o Coordenador.
export interface AnnouncementDailyLimit {
  unit: { id: string; name: string; used: number; limit: number };
  organization: { used: number; limit: number } | null;
}

export interface AnnouncementList {
  items: AnnouncementItem[];
  page: number;
  size: number;
  total: number;
}

// Espelham AnnouncementTargets, AnnouncementDraft, AnnouncementPreview, AnnouncementCreated e AnnouncementImage (RF-COM-02).
export type AnnouncementChannel = "PORTAL" | "EMAIL" | "WHATSAPP";

export interface AnnouncementTargets {
  units: { id: string; name: string }[];
  classes: { id: string; name: string; unitId: string; modalityId: string; groupLink: string | null }[];
  modalities: { id: string; name: string; unitId: string }[];
  organization: boolean;
}

export interface AnnouncementDraft {
  targetKind: "CLASS" | "MODALITY" | "UNIT" | "ORGANIZATION";
  classId?: string;
  modalityId?: string;
  unitId?: string;
  type?: AnnouncementType;
  title?: string;
  body?: string;
  channels: AnnouncementChannel[];
  imageName?: string;
  pinnedUntil?: string;
  sendAt?: string;
  noClassDayId?: string;
  /** Dia (AAAA-MM-DD) e hora (HH:MM) do fato de que o comunicado trata; limitam o `sendAt` (RNF-53). */
  aboutDate?: string;
  aboutTime?: string;
}

export interface AnnouncementPreview {
  recipients: number;
  students: number;
  adults: number;
  guardians: number;
  portal: number;
  email: number;
  whatsapp: { mode: "GROUP" | "CONVERSATION"; groupLink: string | null } | null;
  channels: AnnouncementChannel[];
}

export interface AnnouncementCreated {
  id: string;
  status: "SCHEDULED" | "SENT";
  recipients: number | null;
}

export interface AnnouncementImage {
  name: string;
  url: string;
}

// Espelha AnnouncementTemplates do OpenAPI (RN-COM-12): o título e o texto em uso de cada tipo, com {campo} por preencher.
export type AnnouncementTemplates = Record<AnnouncementType, { title: string; body: string }>;
