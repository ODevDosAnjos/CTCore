import { createElement, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import type { NotificationPreferences } from "@/features/notifications/useNotifications";
import { ActionError } from "@/components/errors/ActionError";

/** GET/PUT /notifications/preferences com rascunho local: "Salvar" grava, "Descartar" volta ao gravado. */
export function useNotificationPrefs() {
  const { t } = useTranslation();
  const toast = useToast();
  const q = useApiQuery<NotificationPreferences>("/notifications/preferences");
  const [draft, setDraft] = useState<boolean>();
  const [saving, setSaving] = useState(false);
  const prefs = q.data;
  const receiveAll = draft ?? prefs?.receiveAll ?? false;
  return {
    status: prefs ? ("ready" as const) : q.status === "forbidden" ? ("forbidden" as const) : q.status === "loading" ? ("loading" as const) : ("error" as const),
    prefs,
    receiveAll,
    dirty: !!prefs && receiveAll !== prefs.receiveAll,
    saving,
    setReceiveAll: (v: boolean) => {
      setDraft(v);
    },
    discard: () => {
      setDraft(undefined);
    },
    retry: q.reload,
    save: async () => {
      setSaving(true);
      try {
        const saved = await api<NotificationPreferences>("/notifications/preferences", { method: "PUT", body: { receiveAll } });
        q.setData(() => saved);
        setDraft(undefined);
        toast.success(t("account.notifications.saved"));
      } catch (e) {
        toast.error(createElement(ActionError, { plain: true, error: e })); // a mudança fica no rascunho
      } finally {
        setSaving(false);
      }
    },
  };
}
