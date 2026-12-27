import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ActionError } from "@/components/errors/ActionError";
import { RecordField, RecordFields } from "@/components/record/RecordSection";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { CopyInviteLink } from "./CopyInviteLink";
import type { PortalInviteResult, StudentRecord } from "./types";

// RN-ACE-26, RN-ACE-29 (issue 1178): o acesso do aluno adulto ao portal, no cartão Contato: convidar, copiar o link, cancelar o convite e tirar o acesso.
export function PortalAccess({ record, onChanged }: { record: StudentRecord; onChanged: () => void }) {
  const { t, i18n } = useTranslation();
  const k = "students.record.summary.access.";
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const access = record.portalAccess ?? "NONE";
  const canInvite = access === "NONE" && !!record.contact?.email;
  const pending = access === "PENDING";

  // Recusa por situação (409): alguém mudou o acesso antes; a ficha é buscada de novo.
  function failed(e: unknown) {
    const code = e instanceof ApiError ? e.code : "generic";
    toast.error(i18n.exists(`${k}errors.${code}`) ? t(`${k}errors.${code}`) : <ActionError plain error={e} />);
    if (code === "CONFLICT") onChanged();
  }

  async function invite() {
    setBusy(true);
    try {
      const { inviteStatus } = await api<PortalInviteResult>(`/students/${record.id}/portal-invite`, { method: "POST" });
      const text = t(inviteStatus === "FAILED" ? `${k}inviteFailed` : `enrollmentWizard.done.invite.${inviteStatus}`);
      if (inviteStatus === "SENT") toast.success(text);
      else toast.error(text);
      onChanged();
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    try {
      await api(`/students/${record.id}/portal-access/remove`, { method: "POST" });
      toast.success(t(pending ? `${k}canceled` : `${k}removed`, { name: record.name }));
      onChanged();
    } catch (e) {
      failed(e);
    }
  }

  return (
    <div className="mt-3 flex flex-col gap-2">
      <RecordFields>
        <RecordField label={t(`${k}label`)}>{t(`${k}${access}`)}</RecordField>
      </RecordFields>
      {access === "NONE" && !canInvite && <p className="text-sm text-muted-foreground">{t(`${k}fillEmail`)}</p>}
      <div className="flex flex-wrap gap-2">
        {canInvite && (
          <Button writes variant="secondary" className="min-h-11" loading={busy} onClick={() => void invite()}>
            {t(`${k}invite`)}
          </Button>
        )}
        {pending && <CopyInviteLink path={`/students/${record.id}/portal-invite/link`} label={t("students.record.summary.copyLink")} onChanged={onChanged} />}
        {(pending || access === "ACTIVE") && (
          <Button writes variant="ghost" className="min-h-11" onClick={() => setRemoving(true)}>
            {t(pending ? `${k}cancel` : `${k}remove`)}
          </Button>
        )}
      </div>
      {removing && (
        <ConfirmDialog
          open
          onOpenChange={setRemoving}
          tone="danger"
          size="sm"
          title={t(pending ? `${k}cancel` : `${k}removeTitle`)}
          summary={t(pending ? `${k}cancelSummary` : `${k}removeSummary`, { name: record.name })}
          confirmLabel={t(pending ? `${k}cancelYes` : `${k}removeYes`)}
          onConfirm={remove}
        />
      )}
    </div>
  );
}
