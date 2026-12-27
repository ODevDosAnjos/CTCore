import { useState } from "react";
import type { WriteError } from "./platformWrite";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Card } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DataTable, type Column } from "@/components/query/DataTable";
import { RowCard } from "@/components/query/RowCard";
import { RowMenu } from "@/components/query/RowMenu";
import { useBelowSm } from "@/components/query/useBelowSm";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { formatCurrency, formatDate } from "@/lib/format";
import { hrefOf } from "@/routes";
import { PlatformCouponDialog } from "./PlatformCouponDialog";
import { usePlatformCouponActions, usePlatformCoupons, type Coupon } from "./usePlatformCoupons";

const discount = (c: Coupon) => (c.kind === "PERCENT" ? `${c.value}%` : formatCurrency(c.value));
const cycles = (t: TFunction, c: Coupon) => (c.cyclesTotal === null ? t("platform.coupons.noEnd") : String(c.cyclesTotal));
const validity = (t: TFunction, c: Coupon) => (c.validUntil === null ? t("platform.coupons.noDate") : formatDate(c.validUntil));
const uses = (t: TFunction, c: Coupon) =>
  c.maxUses === null ? t("platform.coupons.uses", { count: c.organizations.length }) : t("platform.coupons.usesOf", { count: c.organizations.length, max: c.maxUses });
const badge = (t: TFunction, c: Coupon) => <StatusBadge status={c.status} label={t(`platform.coupons.status.${c.status}`)} />;
const organizations = (c: Coupon) =>
  c.organizations.length === 0 ? null : (
    <span className="flex flex-wrap gap-x-3">
      {c.organizations.map((o) => (
        <Link key={o.id} to={hrefOf("platformOrganization", { id: o.id })} className="inline-flex min-h-11 items-center break-words underline">
          {o.name}
        </Link>
      ))}
    </span>
  );

// RF-PNL-12: Plataforma › Cupons, só o Dono (o servidor é a barreira; o Suporte nem vê o item do menu). A moldura é da rota-pai (PlatformShell).
export function PlatformCouponsPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const narrow = useBelowSm();
  const q = usePlatformCoupons();
  const actions = usePlatformCouponActions();
  // false = janela de criação; objeto = edição; null = fechada
  const [form, setForm] = useState<Coupon | false | null>(null);
  const [off, setOff] = useState<Coupon | null>(null);

  const menu = (c: Coupon) => (
    <RowMenu
      always
      label={t("platform.coupons.actionsFor", { code: c.code })}
      actions={[
        { key: "edit", label: t("platform.coupons.edit"), onSelect: () => setForm(c) },
        ...(c.status === "INACTIVE" ? [] : [{ key: "off", label: t("platform.coupons.deactivate"), onSelect: () => setOff(c), danger: true }]),
      ]}
    />
  );
  const column = (key: string, render: Column<Coupon>["render"], align?: Column<Coupon>["align"]): Column<Coupon> => ({ key, label: t(`platform.coupons.columns.${key}`), align, render });
  const columns: Column<Coupon>[] = [
    column("code", (c) => <strong className="break-all">{c.code}</strong>),
    column("discount", discount, "end"),
    column("cycles", (c) => cycles(t, c), "center"),
    column("validity", (c) => validity(t, c)),
    column("uses", (c) => uses(t, c), "center"),
    column("status", (c) => badge(t, c)),
    column("organizations", organizations),
    { ...column("actions", menu), hideLabel: true },
  ];

  const newButton = <Button onClick={() => setForm(false)}>{t("platform.coupons.new")}</Button>;
  const rows = q.status === "ready" ? q.data : undefined;
  let body: React.ReactNode;
  if (q.status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (q.status === "loading") body = <LoadingState variant="card" />;
  else if (!rows) body = <ErrorState variant="card" onRetry={q.reload} />;
  else if (rows.length === 0) body = <EmptyState variant="card" title={t("platform.coupons.emptyTitle")} text={t("platform.coupons.emptyText")} action={newButton} />;
  else if (narrow)
    body = (
      <ul className="flex flex-col gap-3">
        {rows.map((c) => (
          <li key={c.id}>
            <Card>
              <RowCard
                title={c.code}
                meta={
                  <>
                    <span>{`${discount(c)} · ${t("platform.coupons.columns.cycles")}: ${cycles(t, c)}`}</span>
                    <span>{`${t("platform.coupons.columns.validity")}: ${validity(t, c)} · ${uses(t, c)}`}</span>
                    {organizations(c)}
                  </>
                }
                badge={badge(t, c)}
                action={menu(c)}
              />
            </Card>
          </li>
        ))}
      </ul>
    );
  else
    body = (
      <Card>
        <DataTable columns={columns} rows={rows} rowKey={(c) => c.id} order="" onOrder={() => {}} />
      </Card>
    );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("platform.coupons.title")} actions={rows && rows.length > 0 ? newButton : undefined} />
      {body}
      {form !== null && <PlatformCouponDialog coupon={form || null} onClose={() => setForm(null)} onSaved={q.reload} />}
      {off && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setOff(null)}
          title={t("platform.coupons.off.title")}
          summary={t("platform.coupons.off.summary")}
          summaryItems={[off.code]}
          confirmLabel={t("platform.coupons.off.confirm")}
          tone="danger"
          onConfirm={async () => {
            try {
              await actions.deactivate(off.id);
            } catch (e) {
              toast.error((e as WriteError).failure);
              throw e;
            }
            toast.success(t("platform.coupons.off.done"));
            q.reload();
            setOff(null);
          }}
        />
      )}
    </div>
  );
}
