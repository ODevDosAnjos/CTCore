import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatPhone } from "@/components/fields/masks";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { useToast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/ui/badge";
import { PersonRow } from "@/components/ui/person-row";
import { api, ApiError } from "@/lib/api";
import { CopyInviteLink } from "./CopyInviteLink";
import { GuardianEditDialog } from "./GuardianEditDialog";
import { GuardianLinkDialog } from "./GuardianLinkDialog";
import type { StudentGuardianAccess, StudentRecord, StudentRecordGuardian } from "./types";
import { ActionError } from "@/components/errors/ActionError";

const ACCESS: Record<StudentGuardianAccess, { badge: string; label: string }> = {
  ACTIVE: { badge: "CONFIRMED", label: "accessActive" },
  PENDING: { badge: "PENDING", label: "accessPending" },
  ENDED: { badge: "ENDED", label: "accessEnded" },
  EXPIRED: { badge: "ENDED", label: "accessExpired" },
};

// RN-RSP-02, RN-RSP-05: lista os responsáveis e usa as rotas de #54. Recusa do servidor aparece aqui, sem fechar o painel; ao concluir, a ficha é recarregada.
export function RecordGuardians({ record, onChanged, canManage = false }: { record: StudentRecord; onChanged: () => void; canManage?: boolean }) {
  const { t, i18n } = useTranslation();
  const k = "students.record.guardians.";
  const toast = useToast();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [unlinking, setUnlinking] = useState<StudentRecordGuardian | null>(null);
  const [linking, setLinking] = useState(false);
  const [editing, setEditing] = useState<StudentRecordGuardian | null>(null);
  const [removing, setRemoving] = useState<StudentRecordGuardian | null>(null);
  const base = `/students/${record.id}/guardians`;
  const full = record.guardians.length >= 2;
  const other = unlinking ? record.guardians.find((g) => g.guardianId !== unlinking.guardianId) : undefined;

  async function run(work: () => Promise<unknown>, done: string, key = "") {
    setBusyKey(key);
    try {
      await work();
      toast.success(done);
      onChanged();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "generic";
      toast.error(i18n.exists(`${k}errors.${code}`) ? t(`${k}errors.${code}`) : <ActionError plain error={e} />);
      if (code === "CONFLICT") onChanged(); // o acesso mudou antes: a ficha na tela está velha
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {record.minor && record.age != null && <Banner tone="info">{t(`${k}minorNotice`, { name: record.name.split(" ")[0], age: record.age })}</Banner>}
      {record.guardians.length === 0 ? (
        <p className="text-muted-foreground">
          {record.pendingGuardian ? t(`${k}pending`, { name: record.pendingGuardian.name, phone: formatPhone(record.pendingGuardian.phone) }) : t(`${k}empty`)}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {record.guardians.map((g) => {
            const phone = g.phone && formatPhone(g.phone);
            const badges = (
              <>
                {g.financial && <StatusBadge status="ACTIVE" label={t(`${k}financial`)} />}
                {g.access && <StatusBadge status={ACCESS[g.access].badge} label={t(`${k}${ACCESS[g.access].label}`)} />}
              </>
            );
            return (
              <li key={g.guardianId} className="flex flex-col gap-3 rounded-card border bg-card p-3">
                <PersonRow name={g.name} secondary={[phone, g.email].filter(Boolean).join(" · ")} badges={badges} />
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    <Button writes variant="secondary" className="min-h-11" onClick={() => setEditing(g)}>
                      {t(`${k}edit.open`)}
                    </Button>
                    {(g.access === "PENDING" || g.access === "ENDED") && (
                      <Button writes variant="secondary" className="min-h-11" loading={busyKey === `invite-${g.guardianId}`} onClick={() => run(() => api(`${base}/${g.guardianId}/invite`, { method: "POST" }), t(g.access === "ENDED" ? `${k}invited` : `${k}resent`, { name: g.name }), `invite-${g.guardianId}`)}>
                        {t(g.access === "ENDED" ? `${k}inviteAgain` : `${k}resend`)}
                      </Button>
                    )}
                    {g.access === "PENDING" && <CopyInviteLink path={`${base}/${g.guardianId}/invite/link`} label={t(`${k}copyLink`)} onChanged={onChanged} />}
                    {!g.financial && (
                      <Button writes variant="ghost" className="min-h-11" loading={busyKey === `fin-${g.guardianId}`} onClick={() => run(() => api(`${base}/${g.guardianId}`, { method: "PUT", body: { financial: true } }), t(`${k}madeFinancial`, { name: g.name }), `fin-${g.guardianId}`)}>
                        {t(`${k}makeFinancial`)}
                      </Button>
                    )}
                    <Button writes variant="danger" className="min-h-11" onClick={() => setUnlinking(g)}>
                      {t(`${k}unlink`)}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canManage && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <Button writes className="min-h-11 w-full sm:w-auto" disabled={full} onClick={() => setLinking(true)}>
              {t(`${k}link`)}
            </Button>
            {full && <span className="text-sm text-muted-foreground">{t(`${k}limit`)}</span>}
          </div>
          <p className="text-xs text-muted-foreground">{t(`${k}rule`)}</p>
        </div>
      )}
      {unlinking && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setUnlinking(null)}
          tone="danger"
          size="sm"
          title={t(`${k}unlinkTitle`)}
          subtitle={t(unlinking.financial ? `${k}unlinkSubtitleFinancial` : `${k}unlinkSubtitle`, { name: unlinking.name })}
          summary={t(`${k}unlinkSummary`, { name: unlinking.name, student: record.name.split(" ")[0] })}
          summaryLabel={t("students.record.enrollment.summaryLabel")}
          summaryItems={[
            ...(unlinking.financial && other ? [t(`${k}unlinkPromoted`, { other: other.name })] : []),
            ...(other ? [t(`${k}unlinkKept`, { student: record.name.split(" ")[0] })] : []),
            t(`${k}unlinkAudit`),
          ]}
          reason="required"
          reasonContext="UNLINK_GUARDIAN"
          confirmLabel={t(`${k}unlinkYes`)}
          onConfirm={(reason, reasonText) => run(() => api(`${base}/${unlinking.guardianId}/unlink`, { method: "POST", body: { reason, ...(reasonText ? { reasonText } : {}) } }), t(`${k}unlinked`, { name: unlinking.name }))}
        />
      )}
      {editing && (
        <GuardianEditDialog
          path={`${base}/${editing.guardianId}/data`}
          onClose={() => setEditing(null)}
          onSaved={(name) => {
            setEditing(null);
            toast.success(t(`${k}edit.saved`, { name }));
            onChanged();
          }}
          onRemoveAccess={() => {
            setRemoving(editing);
            setEditing(null);
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setRemoving(null)}
          tone="danger"
          size="sm"
          title={t("students.record.summary.access.removeTitle")}
          summary={t("students.record.summary.access.removeSummary", { name: removing.name })}
          confirmLabel={t("students.record.summary.access.removeYes")}
          onConfirm={() => run(() => api(`${base}/${removing.guardianId}/access/remove`, { method: "POST" }), t("students.record.summary.access.removed", { name: removing.name }))}
        >
          <p>{t(`${k}removeNotices`, { email: removing.email })}</p>
        </ConfirmDialog>
      )}
      <GuardianLinkDialog
        studentId={record.id}
        open={linking}
        onOpenChange={setLinking}
        onLinked={(name) => {
          toast.success(t(`${k}linked`, { name }));
          onChanged();
        }}
      />
    </div>
  );
}
