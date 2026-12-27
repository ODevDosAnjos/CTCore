// Espelha AnnouncementItem, AnnouncementList e AnnouncementType do OpenAPI (RF-COM-01).
// RN-COM-04: a ordem é a dos chips e do filtro (issue 658: "Aula avulsa" e "Outro").
export const ANNOUNCEMENT_TYPES = ["CANCELED_CLASS", "EXTRA_CLASS", "TEACHER_CHANGE", "SCHEDULE_CHANGE", "NO_CLASS_DAY", "GENERAL", "OTHER"] as const;
export type AnnouncementType = (typeof ANNOUNCEMENT_TYPES)[number];

export interface AnnouncementItem {
  id: string;
  date: string;
  target: { kind: "CLASS" | "CLASSES" | "MODALITY" | "UNIT" | "ORGANIZATION" | "STUDENTS"; id: string | null; name: string | null };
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
  /** RN-COM-06: agendado que quem lista pode editar. */
  editable: boolean;
  /** Texto sem os sinais do formato, só para o Professor (RN-COM-01); nulo para a gestão. */
  body?: string | null;
}

// Espelha AnnouncementEditable do OpenAPI (issue 1112): o agendado como está gravado.
export interface AnnouncementEditable {
  targetKind: "CLASS" | "MODALITY" | "UNIT" | "ORGANIZATION" | "STUDENTS";
  unitId: string | null;
  classId: string | null;
  modalityId: string | null;
  studentIds: string[] | null;
  type: AnnouncementType;
  title: string;
  body: string;
  channels: AnnouncementChannel[];
  pinnedUntil: string | null;
  sendAt: string;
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

// Espelham AnnouncementTargets, AnnouncementDraft, AnnouncementPreview, AnnouncementCreated (RF-COM-02).
export type AnnouncementChannel = "PORTAL" | "EMAIL";

export interface AnnouncementTargets {
  units: { id: string; name: string }[];
  classes: { id: string; name: string; unitId: string; modalityId: string }[];
  modalities: { id: string; name: string; unitId: string }[];
  organization: boolean;
}

export interface AnnouncementDraft {
  targetKind: "CLASS" | "MODALITY" | "UNIT" | "ORGANIZATION" | "STUDENTS";
  studentIds?: string[];
  classId?: string;
  modalityId?: string;
  unitId?: string;
  type?: AnnouncementType;
  title?: string;
  body?: string;
  channels: AnnouncementChannel[];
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
  channels: AnnouncementChannel[];
}

export interface AnnouncementCreated {
  id: string;
  status: "SCHEDULED" | "SENT";
  recipients: number | null;
}

// Espelha AnnouncementTemplates do OpenAPI (RN-COM-12): o título e o texto em uso de cada tipo, com {campo} por preencher.
export type AnnouncementTemplates = Record<AnnouncementType, { title: string; body: string }>;
