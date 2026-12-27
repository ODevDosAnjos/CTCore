import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { useListTo } from "@/components/query/useListTo";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Drawer } from "@/components/ui/drawer";
import { auditWhat, auditWho, type AuditItem } from "@/features/data-security/AuditTab";
import { fieldLabel, formatValue, visibleChanges, type Change } from "@/features/data-security/auditFields";
import { useSession } from "@/features/auth/SessionProvider";
import { usePermissions } from "@/features/permissions/usePermissions";
import { reasonLabel } from "@/features/reasons/reasonLabel";
import { formatDateTime } from "@/lib/format";
import { useApiQuery } from "@/lib/useApiQuery";
import { canAccess, hrefOf, routeById } from "@/routes";

/** Espelha AuditDetail do OpenAPI (RF-AUD-02). */
export type AuditDetail = AuditItem & {
  changes: Change[];
  reasonCode: string | null;
  reason: string | null;
  anonymized: boolean;
  target: { type: string; id: string } | null;
};

/** D5: a tela do item alterado; sem tela própria, a lista ou a aba onde ele está. Tipo fora daqui não tem atalho. */
const TARGETS: Record<string, { route: string; record?: boolean; tab?: string }> = {
  student: { route: "studentRecord", record: true },
  charge: { route: "chargePanel", record: true },
  teacher: { route: "teacherPanel", record: true },
  training_class: { route: "classPanel", record: true },
  lesson: { route: "lesson", record: true },
  agenda_event: { route: "agendaEvent", record: true },
  unit: { route: "unitSettings", record: true },
  no_class_day: { route: "recess", record: true },
  organization: { route: "organizationSettings" },
  modality: { route: "organizationSettings", tab: "modalidades" },
  age_range: { route: "organizationSettings", tab: "faixas-etarias" },
  terms_version: { route: "organizationSettings", tab: "termos" },
  plan: { route: "plans" },
  benefit: { route: "benefits" },
  payable: { route: "payables" },
};

// RF-AUD-02: o registro em gaveta sobre a lista (rota-filha da aba); fechar volta à lista com os filtros.
export function AuditRecordPage() {
  const { id = "" } = useParams();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const list = useListTo(hrefOf("dataSecurity"));
  const { state } = useSession();
  const { permissions } = usePermissions();
  const q = useApiQuery<AuditDetail>(`/audit/${encodeURIComponent(id)}`);
  const record = q.data;
  const session = state.status === "ready" ? state.session : undefined;
  const role = session?.links.find((l) => l.id === session.activeLinkId)?.role;

  const target = record?.target && TARGETS[record.target.type];
  const open =
    target && canAccess(routeById(target.route), role, permissions)
      ? () => void navigate(hrefOf(target.route, target.record ? { id: record!.target!.id } : undefined) + (target.tab ? `?aba=${target.tab}` : ""))
      : undefined;

  return (
    <Drawer
      open
      onOpenChange={(o) => !o && void navigate(list)}
      title={record ? auditWhat(t, i18n.exists, record) : t("audit.record.title")}
      eyebrow={record && t(`audit.areas.${record.area}`)}
      subtitle={record && <p className="break-words text-sm text-muted-foreground">{[formatDateTime(record.at), auditWho(t, i18n.exists, record), record.unit?.name ?? t("audit.allUnits")].join(" · ")}</p>}
      action={open && { label: t("audit.record.open"), onClick: open }}
    >
      {q.status === "forbidden" ? (
        <ForbiddenState />
      ) : q.status === "notFound" ? (
        <EmptyState title={t("audit.record.notFound")} text={t("audit.record.notFoundText")} />
      ) : q.status === "error" ? (
        <ErrorState onRetry={q.reload} />
      ) : record ? (
        <Body record={record} />
      ) : (
        <LoadingState />
      )}
    </Drawer>
  );
}

function Body({ record }: { record: AuditDetail }) {
  const { t, i18n } = useTranslation();
  const changes = visibleChanges(record.changes);
  // O que diz se `value` é percentual ou dinheiro: `type` no benefício, `kind` no desconto da assinatura.
  const type = record.changes.find((c) => c.field === "type") ?? record.changes.find((c) => c.field === "kind");
  const reason = record.reason || record.reasonCode ? reasonLabel(t, record.reasonCode && !i18n.exists(`reasons.${record.reasonCode}`) ? "OTHER" : record.reasonCode, record.reason) : null;
  if (record.anonymized) return <p className="text-sm">{t("audit.record.anonymized")}</p>;
  return (
    <div className="flex flex-col gap-5">
      {changes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("audit.record.noValues")}</p>
      ) : (
        <div className="overflow-hidden rounded-md border">
          <table className="w-full table-fixed break-words text-left text-sm">
            <caption className="sr-only">{t("audit.record.changes")}</caption>
            <thead className="bg-surface-soft text-xs uppercase text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2">{t("audit.record.field")}</th>
                <th scope="col" className="px-3 py-2">{t("audit.record.before")}</th>
                <th scope="col" className="px-3 py-2">{t("audit.record.after")}</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.field} className="border-t border-divider align-top">
                  <th scope="row" className="px-3 py-2 font-medium">{fieldLabel(t, i18n.exists, c.field)}</th>
                  <td className="px-3 py-2">{formatValue(t, i18n.exists, c.field, c.before, type?.before)}</td>
                  <td className="px-3 py-2">{formatValue(t, i18n.exists, c.field, c.after, type?.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {reason && (
        <dl className="text-sm">
          <dt className="text-xs text-muted-foreground">{t("audit.record.reason")}</dt>
          <dd className="break-words">{reason}</dd>
        </dl>
      )}
    </div>
  );
}
