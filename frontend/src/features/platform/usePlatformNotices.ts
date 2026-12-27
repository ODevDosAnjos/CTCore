import { useTranslation } from "react-i18next";
import { useApiQuery } from "@/lib/useApiQuery";
import { writePlatform } from "./platformWrite";

// Espelha PlatformNotice e PlatformNoticeInput do OpenAPI (RF-PNL-08).
export type NoticeAudience = "COORDINATOR" | "ADMINISTRATOR" | "TEACHER";
export interface PlatformNotice {
  id: string;
  title: string;
  text: string;
  audience: NoticeAudience[];
  important: boolean;
  startsOn: string;
  endsOn: string;
  status: "SCHEDULED" | "LIVE" | "ENDED";
  emailSent: boolean;
  createdAt: string;
}
export type PlatformNoticeInput = Pick<PlatformNotice, "title" | "text" | "audience" | "important" | "startsOn" | "endsOn">;

// 403 vira "sem permissão" (o servidor é a barreira: só o Dono).
export function usePlatformNotices() {
  const q = useApiQuery<PlatformNotice[]>("/platform/notices");
  return { ...q, status: q.status === "idle" ? ("loading" as const) : q.status };
}

/** Cria, edita e encerra; o erro (WriteError) traz o texto da janela e o de cada campo. Quem chama recarrega a lista. */
export function usePlatformNoticeActions() {
  const { t } = useTranslation();
  return {
    create: (body: PlatformNoticeInput) => writePlatform(t, "notice", "/platform/notices", "POST", body),
    update: (id: string, body: PlatformNoticeInput) => writePlatform(t, "notice", `/platform/notices/${id}`, "PUT", body),
    end: (id: string) => writePlatform(t, "notice", `/platform/notices/${id}/end`, "POST"),
  };
}
