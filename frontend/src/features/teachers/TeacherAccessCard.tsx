import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RecordSection } from "@/components/record/RecordSection";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useApiQuery } from "@/lib/useApiQuery";
import { formatCurrency } from "@/lib/format";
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

// RN-ASS-21: o valor da vaga vem do servidor (só o Coordenador o lê; para os outros o texto fica sem o valor).
function SeatPrice() {
  const { t } = useTranslation();
  const price = useApiQuery<{ adminSeatCents: number }>("/organization/admin-seat-price").data?.adminSeatCents;
  return price === undefined ? null : <> {t("teachers.panel.access.management.cost", { value: formatCurrency(price) })}</>;
}

/**
 * Cartão "Acessos" da ficha do professor (issue 954): duas linhas, "Portal do professor" (o convite e a situação, com a ação certa dentro do cartão)
 * e "Gestão da unidade" (a chave por unidade, que ocupa uma vaga de Administrador). Ação sem permissão ou fora do estado não aparece (RNF-57).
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
        {management.units.length > 0 && (
          <Line title={t("teachers.panel.access.management.title")}>
            <p className="text-sm text-muted-foreground">
              {t("teachers.panel.access.management.seat")}
              {management.canChange && <SeatPrice />}
            </p>
            {!hasAccess && management.canChange && <p className="text-sm text-muted-foreground">{t("teachers.panel.management.needsAccess")}</p>}
            {hasAccess && !management.canChange && <p className="text-sm text-muted-foreground">{t("teachers.panel.management.readOnly")}</p>}
            <ul className="flex flex-col gap-3">
              {management.units.map((u) => (
                <li key={u.unitId} className="flex flex-wrap items-center justify-between gap-3">
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="break-words">{u.name}</span>
                    {u.invitePending && <StatusBadge status="PENDING" label={t("teachers.panel.management.invitePending")} />}
                  </span>
                  <Switch
                    checked={u.enabled}
                    label={t("teachers.panel.management.unitLabel", { unit: u.name })}
                    disabled={!management.canChange || (!u.enabled && (!hasAccess || teacher.status !== "ACTIVE"))}
                    onCheckedChange={() => onSwitch({ unitId: u.unitId, name: u.name, enabled: u.enabled })}
                  />
                </li>
              ))}
            </ul>
          </Line>
        )}
      </div>
    </RecordSection>
  );
}
