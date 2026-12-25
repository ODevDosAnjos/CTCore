import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router";
import { FormCard } from "@/components/forms/FormPage";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { listSearch, useListTo } from "@/components/query/useListTo";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { FormFooter } from "@/components/ui/form-footer";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { useUnitScope } from "@/features/units/UnitScopeProvider";
import { ApiError } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { hrefOf } from "@/routes";
import { UnitChecks } from "./UnitChecks";
import { changeUnits, useUsers, type StaffUser } from "./useUsers";
import { ActionError } from "@/components/errors/ActionError";

// R5 / D5: o cliente envia as unidades desejadas ao seu alcance; as demais do vínculo o servidor preserva.
function Form({ user, price, onClose, onSaved }: { user: StaffUser; price: number; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const { units: choices } = useUnitScope();
  const [unitIds, setUnitIds] = useState(() => user.units.map((u) => u.id).filter((id) => choices.some((c) => c.id === id)));
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string>();
  const [last, setLast] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // D6 (issue 894): só vínculo ativo ocupa vaga; convite pendente não mostra aumento.
  const before = user.units.map((u) => u.id);
  const added = user.status === "ACTIVE" ? unitIds.filter((id) => !before.includes(id)).length : 0;
  const removed = before.some((id) => choices.some((c) => c.id === id) && !unitIds.includes(id));

  async function submit() {
    setLast([]);
    if (unitIds.length === 0) return setError(t("administrators.invite.unitsRequired"));
    setError(undefined);
    setFailure(null);
    setBusy(true);
    try {
      await changeUnits(user.linkId, unitIds);
    } catch (e) {
      if (e instanceof ApiError && e.code === "LAST_UNIT_ADMINISTRATOR") {
        setLast((e.fields[0]?.message ?? "").split(",").map((id) => choices.find((c) => c.id === id)?.name ?? id));
      } else setFailure(e);
      setBusy(false);
      return;
    }
    setBusy(false);
    onSaved();
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void submit();
      }}
    >
      <FormCard title={t("administrators.edit.unitsCard")}>
        {failure != null && <ActionError error={failure} />}
        <UnitChecks units={choices} value={unitIds} onChange={setUnitIds} error={error} />
        {user.status === "ACTIVE" && (added > 0 || removed) && (
          <div className="flex flex-col gap-1">
            {added > 0 && <p className="text-[13px] font-medium">{t("administrators.cost.riseUnits", { total: formatCurrency(price * added) })}</p>}
            {removed && <p className="text-[13px] text-muted-foreground">{t("administrators.cost.noRefund")}</p>}
          </div>
        )}
        {last.length > 0 && (
          <Banner tone="warn">
            <p className="font-medium">{t("administrators.lastAdmin.explain")}</p>
            <ul className="list-disc pl-5">
              {last.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </Banner>
        )}
      </FormCard>
      <FormFooter>
        <Button type="button" variant="secondary" className="min-h-11" onClick={onClose} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" className="min-h-11" loading={busy}>
          {t("administrators.edit.save")}
        </Button>
      </FormFooter>
    </form>
  );
}

// RF-ACE-06 e RNF-59: edição das unidades do Administrador como tela (modelo Formulário); cancelar e salvar voltam à ficha.
export function AdministratorEditPage() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const api = useUsers(true);
  const listTo = useListTo("/administradores");
  const panel = hrefOf("administratorPanel", { id }) + listSearch(search);
  const user = api.users?.find((u) => u.linkId === id && u.role === "ADMINISTRATOR");
  useScreenTrail({ list: listTo, parts: [{ label: user?.name ?? t("administrators.panel.eyebrow"), to: panel }, { label: t("administrators.edit.title") }] });
  const missing = !!api.users && (!user || user.status === "ENDED");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("administrators.edit.title")} />
      {api.status === "loading" && <LoadingState shape="form" />}
      {api.status === "forbidden" && <ForbiddenState />}
      {api.status === "error" && <ErrorState onRetry={api.retry} />}
      {missing && <EmptyState title={t("administrators.panel.notFoundTitle")} text={t("administrators.panel.notFoundText")} />}
      {user && !missing && !user.canManage && <ForbiddenState />}
      {user && !missing && user.canManage && (
        <Form
          key={user.linkId}
          user={user}
          price={api.price}
          onClose={() => void navigate(panel)}
          onSaved={() => {
            toast.success(t("administrators.edit.done"));
            void navigate(panel);
          }}
        />
      )}
    </div>
  );
}
