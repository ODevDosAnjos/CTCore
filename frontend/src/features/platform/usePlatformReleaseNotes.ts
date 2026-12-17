import { useTranslation } from "react-i18next";
import { useApiQuery } from "@/lib/useApiQuery";
import { writePlatform } from "./platformWrite";

// Espelha ReleaseNote e ReleaseNoteInput do OpenAPI (RF-PNL-08); `area` é um dos grupos do menu da gestão.
export const NOTE_AREAS = ["home", "operation", "people", "finance", "reports", "settings"] as const;
export type NoteArea = (typeof NOTE_AREAS)[number];
export interface ReleaseNote {
  id: string;
  publishedOn: string;
  area: NoteArea;
  title: string;
  text: string;
  createdAt: string;
}
export type ReleaseNoteInput = Pick<ReleaseNote, "publishedOn" | "area" | "title" | "text">;

export function usePlatformReleaseNotes() {
  const q = useApiQuery<ReleaseNote[]>("/platform/release-notes");
  return { ...q, status: q.status === "idle" ? ("loading" as const) : q.status };
}

/** Cria, edita e apaga; o erro (WriteError) traz o texto da janela e o de cada campo. Quem chama recarrega a lista. */
export function usePlatformReleaseNoteActions() {
  const { t } = useTranslation();
  return {
    create: (body: ReleaseNoteInput) => writePlatform(t, "note", "/platform/release-notes", "POST", body),
    update: (id: string, body: ReleaseNoteInput) => writePlatform(t, "note", `/platform/release-notes/${id}`, "PUT", body),
    remove: (id: string) => writePlatform(t, "note", `/platform/release-notes/${id}`, "DELETE"),
  };
}
