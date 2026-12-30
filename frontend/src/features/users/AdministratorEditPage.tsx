import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router";
import { FormCard } from "@/components/forms/FormPage";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { listSearch, useListTo } from "@/components/query/useListTo";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { FormFooter } from "@/components/ui/form-footer";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { useUnitScope } from "@/features/units/UnitScopeProvider";
import { ApiError } from "@/lib/api";
import { hrefOf } from "@/routes";
import { UnitChecks } from "./UnitChecks";
import { changePermissions, changeUnits, PERMISSION_KEYS, useUsers, type StaffUser } from "./useUsers";
import { ActionError } from "@/components/errors/ActionError";

// R5 / D5: o cliente envia as unidades desejadas ao seu alcance; as demais do vínculo o servidor preserva. RN-ACE-32: as liberações vão juntas.
function Form({ user, onClose, onSaved }: { user: StaffUser; onClose: () => void; onSaved: (done: "done" | "donePermissions" | "doneBoth" | null) => void }) {
  const { t } = useTranslation();
  const { units: choices } = useUnitScope();
  const [initialIds] = useState(() => user.units.map((u) => u.id).filter((id) => choices.some((c) => c.id === id)));
  const [unitIds, setUnitIds] = useState(initialIds);
  const [released, setReleased] = useState(user.permissions);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string>();
  const [last, setLast] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Só vai ao servidor o que mudou. `user` é a última leitura: o que já foi salvo numa tentativa anterior não conta mais.
  const keysChanged = PERMISSION_KEYS.some((k) => released[k] !== user.permissions[k]);
  const unitsChanged = unitIds.length !== initialIds.length || unitIds.some((id) => !initialIds.includes(id));

  async function submit() {
    setLast([]);
    if (unitIds.length === 0) return setError(t("administrators.invite.unitsRequired"));
    setError(undefined);
    setFailure(null);
    setBusy(true);
    try {
      // As liberações vão primeiro: se as unidades forem recusadas, elas já estão salvas e repetir é seguro.
      if (keysChanged) await changePermissions(user.linkId, released);
      if (unitsChanged) await changeUnits(user.linkId, unitIds);
    } catch (e) {
      if (e instanceof ApiError && e.code === "LAST_UNIT_ADMINISTRATOR") {
        setLast((e.fields[0]?.message ?? "").split(",").map((id) => choices.find((c) => c.id === id)?.name ?? id));
      } else setFailure(e);
      setBusy(false);
      return;
    }
    setBusy(false);
    onSaved(unitsChanged ? (keysChanged ? "doneBoth" : "done") : keysChanged ? "donePermissions" : null);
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
      <FormCard title={t("administrators.permissions.title")}>
        <p className="text-sm text-muted-foreground">{t("administrators.permissions.help")}</p>
        {PERMISSION_KEYS.map((k) => (
          <div key={k} className="flex flex-col gap-1">
            <p className="font-medium">{t(`administrators.permissions.${k}.name`)}</p>
            <Switch
              checked={released[k]}
              onCheckedChange={(on) => setReleased((r) => ({ ...r, [k]: on }))}
              label={t(`administrators.permissions.${k}.name`)}
              description={t(`administrators.permissions.${k}.help`)}
              disabled={busy}
            />
          </div>
        ))}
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

// RF-ACE-06 e RNF-59: edição das unidades e das liberações do Administrador como tela (modelo Formulário); cancelar e salvar voltam à ficha.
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
          onClose={() => void navigate(panel)}
          onSaved={(done) => {
            if (done) toast.success(t(`administrators.edit.${done}`));
            void navigate(panel);
          }}
        />
      )}
    </div>
  );
}
