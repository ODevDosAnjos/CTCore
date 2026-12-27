import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { EditConflictDialog, type Difference } from "@/components/EditConflictDialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { useEditConflict } from "@/lib/useEditConflict";
import { LINK_KEYS } from "./SocialLinksCard";
import { OrganizationPane, type Api } from "./OrganizationPane";
import { RANGES, invalidRules, sameRules, toDraft, toRules, type NumericRule, type RulesDraft } from "./rulesDraft";
import { RulesCard } from "./RulesCard";
import type { OrganizationView } from "./useOrganization";
import { ActionError } from "@/components/errors/ActionError";

// RF-ORG-01 (issue 798): as regras têm formulário próprio. O PATCH é o mesmo da Geral; o que esta aba não edita vai igual ao atual.
function RulesForm({ view, api, canEdit }: { view: OrganizationView; api: Api; canEdit: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { save, adopt } = api;
  const form = useRef<HTMLFormElement>(null);
  // Depois da janela de conflito o foco volta ao primeiro campo da aba.
  const firstField = {
    get current() {
      return form.current?.querySelector("input") ?? null;
    },
  };
  const conflict = useEditConflict(api.fetchCurrent);
  const [rules, setRules] = useState<RulesDraft>(toDraft(view.rules));
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [resets, setResets] = useState(0);

  const bad = invalidRules(rules);
  const blocked = bad.length > 0 || busy;
  const dirty = !sameRules(rules, toDraft(view.rules));
  const ruleErrors: Partial<Record<NumericRule | "crossUnitTraining", string>> = {};
  for (const key of bad)
    ruleErrors[key] = t("organization.rules.range", {
      min: RANGES[key][0],
      max: RANGES[key][1],
    });
  for (const key of [...(Object.keys(RANGES) as NumericRule[]), "crossUnitTraining" as const]) {
    if (errors[`rules.${key}`]) ruleErrors[key] ??= errors[`rules.${key}`];
  }

  function discard() {
    setRules(toDraft(view.rules));
    setErrors({});
    setResets((n) => n + 1);
  }

  // Devolve false quando outra pessoa salvou antes (409): a janela de conflito abre e a edição fica como está (RNF-15).
  async function submit(version?: number): Promise<boolean> {
    setBusy(true);
    setErrors({});
    try {
      await save(
        {
          name: view.name,
          ...(Object.fromEntries(LINK_KEYS.map((key) => [key, view[key] ?? null])) as Record<(typeof LINK_KEYS)[number], string | null>),
          rules: toRules(rules),
        },
        version,
      );
      toast.success(t("organization.saved"));
    } catch (e) {
      if (e instanceof ApiError && e.code === "EDIT_CONFLICT") {
        conflict.open();
        return false;
      }
      const fields = e instanceof ApiError ? e.fields : [];
      setErrors(Object.fromEntries(fields.map((f) => [f.field, f.message])));
      toast.error(fields.length ? t("organization.saveError") : <ActionError plain error={e} />);
    } finally {
      setBusy(false);
    }
    return true;
  }

  function differences(current: OrganizationView): Difference[] {
    const mine = toRules(rules);
    const cross = (v: string) => t(`organization.rules.crossUnit.${v}`);
    const fields: [string, string, string, (v: string) => string][] = [
      ...(Object.keys(RANGES) as NumericRule[]).map((key): [string, string, string, (v: string) => string] => [
        t(`organization.rules.${key}`),
        String(mine[key]),
        String(current.rules[key]),
        (v) => v,
      ]),
      [t("organization.rules.crossUnitTraining"), mine.crossUnitTraining, current.rules.crossUnitTraining, cross],
      [t("organization.rules.notifyGraduation"), String(mine.notifyGraduation), String(current.rules.notifyGraduation), (v) => t(`organization.rules.${v === "true" ? "on" : "off"}`)],
    ];
    return fields
      .filter(([, a, b]) => a !== b)
      .map(([label, a, b, show]) => ({
        label,
        mine: show(a),
        current: show(b),
      }));
  }

  return (
    <form
      ref={form}
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (canEdit && dirty && !blocked) void submit();
      }}
    >
      <RulesCard key={resets} savedRetention={view.rules.formerStudentRetentionMonths} draft={rules} onChange={setRules} canEdit={canEdit} errors={ruleErrors} />
      {canEdit && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={!dirty || busy} onClick={discard}>
            {t("organization.discard")}
          </Button>
          <Button type="submit" loading={busy} disabled={!dirty || blocked}>
            {t("organization.save")}
          </Button>
        </div>
      )}
      <EditConflictDialog
        state={conflict.state}
        differences={conflict.state?.status === "ready" ? differences(conflict.state.current) : []}
        busy={busy}
        returnFocusRef={firstField}
        onRetry={conflict.open}
        onClose={conflict.close}
        onReload={() => {
          if (conflict.state?.status !== "ready") return;
          setRules(toDraft(conflict.state.current.rules));
          setErrors({});
          setResets((n) => n + 1);
          adopt(conflict.state.current);
          conflict.close();
        }}
        onOverwrite={() => {
          if (conflict.state?.status !== "ready") return;
          void submit(conflict.state.current.version).then((done) => done && conflict.close());
        }}
      />
    </form>
  );
}

export function RulesTab({ canEdit }: { canEdit: boolean }) {
  return <OrganizationPane canEdit={canEdit}>{(view, api) => <RulesForm view={view} api={api} canEdit={canEdit} />}</OrganizationPane>;
}
