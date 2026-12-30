import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RecordSection } from "@/components/record/RecordSection";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { ManagementTarget } from "./ManagementSwitchDialog";
import type { TeacherDetail } from "./useTeachers";

function Line({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-divider pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </div>
  );
}

/**
 * Cartão "Acessos" da ficha do professor (issue 954): duas linhas, "Portal do professor" (o convite e a situação, com a ação certa dentro do cartão)
 * e "Gestão" (a chave que torna o professor Administrador). Ação sem permissão ou fora do estado não aparece (RNF-57).
 */
export function TeacherAccessCard({
  teacher,
  canWrite,
  onGrant,
  onResend,
  onRemove,
  onSwitch,
}: {
  teacher: TeacherDetail;
  canWrite: boolean;
  onGrant: () => void;
  onResend: () => void;
  onRemove: () => void;
  onSwitch: (target: ManagementTarget) => void;
}) {
  const { t } = useTranslation();
  const manage = canWrite && teacher.status === "ACTIVE";
  const { access, management } = teacher;
  const hasAccess = access === "ACTIVE" || access === "PENDING";
  return (
    <RecordSection title={t("teachers.panel.access.title")}>
      <div className="flex flex-col gap-4">
        <Line title={t("teachers.panel.access.portal.title")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
              {access === "PENDING" && <StatusBadge status="PENDING" label={t("teachers.panel.management.invitePending")} />}
              {t(`teachers.panel.access.portal.${access}`)}
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {manage && (access === "NONE" || access === "ENDED") && (
                <Button writes type="button" variant="secondary" className="min-h-11" onClick={onGrant}>
                  {t("teachers.panel.grant.button")}
                </Button>
              )}
              {manage && access === "PENDING" && (
                <Button writes type="button" variant="secondary" className="min-h-11" onClick={onResend}>
                  {t("teachers.panel.resend")}
                </Button>
              )}
              {manage && hasAccess && (
                <Button writes type="button" variant="secondary" className="min-h-11" onClick={onRemove}>
                  {t("teachers.panel.removeAccess.button")}
                </Button>
              )}
            </span>
          </div>
        </Line>
        <Line title={t("teachers.panel.access.management.title")}>
          <p className="text-sm text-muted-foreground">{t("teachers.panel.access.management.hint")}</p>
          {!hasAccess && management.canChange && <p className="text-sm text-muted-foreground">{t("teachers.panel.management.needsAccess")}</p>}
          {hasAccess && !management.canChange && <p className="text-sm text-muted-foreground">{t("teachers.panel.management.readOnly")}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Switch
              checked={management.enabled}
              label={t("teachers.panel.management.label")}
              disabled={!management.canChange || (!management.enabled && (!hasAccess || teacher.status !== "ACTIVE"))}
              onCheckedChange={() => onSwitch({ enabled: management.enabled })}
            />
            {management.invitePending && <StatusBadge status="PENDING" label={t("teachers.panel.management.invitePending")} />}
          </div>
        </Line>
      </div>
    </RecordSection>
  );
}
