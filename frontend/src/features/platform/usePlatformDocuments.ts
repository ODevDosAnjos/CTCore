import { useTranslation } from "react-i18next";
import { useApiQuery } from "@/lib/useApiQuery";
import { writePlatform } from "./platformWrite";

// Espelha PlatformDocumentSummary e PlatformDocument do OpenAPI (RF-PNL-07).
export const LEGAL_KINDS = ["TERMS", "DPA", "PRIVACY", "ENROLLMENT", "IMAGE_USE"] as const;
export const EMAIL_KINDS = ["WELCOME", "ANNOUNCEMENT_CANCELED_CLASS", "ANNOUNCEMENT_TEACHER_CHANGE", "ANNOUNCEMENT_SCHEDULE_CHANGE", "ANNOUNCEMENT_NO_CLASS_DAY", "ANNOUNCEMENT_GENERAL"] as const;
export type DocumentKind = (typeof LEGAL_KINDS)[number] | (typeof EMAIL_KINDS)[number];
export interface DocumentSummary {
  kind: DocumentKind;
  version: number;
  publishedAt: string | null;
}
export interface PlatformDocument extends DocumentSummary {
  subject: string | null;
  body: string;
  fields: string[];
}
export interface DocumentInput {
  subject?: string;
  body: string;
  baseVersion: number;
}

export function usePlatformDocuments() {
  const q = useApiQuery<{ items: DocumentSummary[] }>("/platform/documents");
  return { ...q, status: q.status === "idle" ? ("loading" as const) : q.status };
}

export function usePlatformDocument(kind: DocumentKind) {
  const q = useApiQuery<PlatformDocument>(`/platform/documents/${kind}`);
  return { ...q, status: q.status === "idle" ? ("loading" as const) : q.status };
}

export function usePublishDocument() {
  const { t } = useTranslation();
  return (kind: DocumentKind, body: DocumentInput) => writePlatform(t, "document", `/platform/documents/${kind}/versions`, "POST", body);
}
