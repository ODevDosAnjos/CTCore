import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { LastChange } from "@/components/LastChange";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { useTabParam } from "@/components/ui/useTabParam";
import { Field, Select, Textarea } from "@/components/ui/field";
import { ApiError } from "@/lib/api";
import { useTerms, type TermsKind, type TermsUnitPreview } from "./useTerms";
import { ActionError } from "@/components/errors/ActionError";

const KINDS: TermsKind[] = ["ENROLLMENT", "IMAGE_USE"];

// RN-MAT-21: o cabeçalho de cada unidade vem pronto do servidor; a tela só mostra.
function Header({ units }: { units: TermsUnitPreview[] }) {
  const { t } = useTranslation();
  const [unitId, setUnitId] = useState<string>();
  const unit = units.find((u) => u.id === unitId) ?? units[0];
  return (
    <Card heading="h2" title={t("terms.header.title")}>
      {!unit ? (
        <p className="text-sm text-muted-foreground">{t("terms.header.empty")}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {units.length > 1 && (
            <Field label={t("terms.header.unit")}>
              {(control) => (
                <Select {...control} value={unit.id} onChange={(e) => setUnitId(e.target.value)}>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {unit.missing.length > 0 && (
            <Banner tone="info">{t("terms.header.missing", { fields: unit.missing.map((f) => t(`terms.fields.names.${f}`)).join(", ") })}</Banner>
          )}
          <p className="whitespace-pre-wrap break-words" data-testid="terms-header">
            {unit.header}
          </p>
        </div>
      )}
    </Card>
  );
}

function TermEditor({ kind }: { kind: TermsKind }) {
  const { t } = useTranslation();
  const api = useTerms(kind);
  const toast = useToast();
  const [text, setText] = useState<string>();
  const [reaccept, setReaccept] = useState<boolean>();
  const [message, setMessage] = useState<ReactNode>();
  const [busy, setBusy] = useState(false);
  if (api.status === "loading") return <LoadingState />;
  if (api.status === "forbidden") return <ForbiddenState />;
  if (!api.data) return <ErrorState onRetry={api.retry} />;

  const { canManage, current, units } = api.data;
  const body = text ?? current.body;
  const changed = body.trim() !== current.body.trim() && body.trim().length > 0;
  const publish = async () => {
    if (reaccept === undefined) return;
    setBusy(true);
    setMessage(undefined);
    try {
      await api.publish({ body, reaccept });
      setText(undefined);
      setReaccept(undefined);
      toast.success(t("terms.published"));
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      const braces = e instanceof ApiError && e.fields.some((f) => f.message.includes("chaves"));
      const key = status === 409 ? "conflict" : braces ? "fields" : status === 400 ? "invalid" : "generic";
      setMessage(key === "generic" ? <ActionError plain error={e} /> : t(`terms.errors.${key}`));
      if (status === 409) api.retry();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {message && <Banner tone="danger">{message}</Banner>}
      {kind === "ENROLLMENT" && <Header units={units} />}
      {canManage ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void publish();
          }}
        >
          <div className="overflow-hidden rounded-card border bg-card">
            <label htmlFor={`terms-${kind}`} className="sr-only">
              {t("terms.editor.label")}
            </label>
            <Textarea id={`terms-${kind}`} className="min-h-64 rounded-none border-0 py-3" value={body} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="rounded-card border bg-card p-4">
            <ChoiceCards
              legend={t("terms.reaccept.legend")}
              value={reaccept === undefined ? "" : reaccept ? "all" : "new"}
              onChange={(v) => setReaccept(v === "all")}
              options={[
                { value: "new", label: t("terms.reaccept.newOnly"), description: t("terms.reaccept.newOnlyText") },
                { value: "all", label: t("terms.reaccept.everyone"), description: t("terms.reaccept.everyoneText") },
              ]}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={busy} disabled={!changed || reaccept === undefined}>
              {t("terms.publish")}
            </Button>
          </div>
        </form>
      ) : (
        <Card heading="h2" title={t("terms.current.title")}>
          <p className="whitespace-pre-wrap break-words">{current.body}</p>
        </Card>
      )}
      {/* R5: o texto de estado vem depois do conteúdo. */}
      <LastChange value={current.publishedAt ? { at: current.publishedAt, by: current.publishedBy } : null} />
    </div>
  );
}

// RF-MAT-05: Coordenador publica; Administrador só consulta (canManage). A barreira de dados é o servidor.
export function TermsTab() {
  const { t } = useTranslation();
  // Item 747 (D2): `?aba=` é a aba de Organização; o tipo do termo fica em `?termo=`.
  const [kind, setKind] = useTabParam<TermsKind>(KINDS, KINDS[0], "termo");
  return (
    <div className="flex flex-col gap-4">
      <Tabs
        label={t("terms.tabs")}
        value={kind}
        onValueChange={setKind}
        tabs={KINDS.map((k) => ({ id: k, label: t(`terms.kinds.${k}`), content: <TermEditor key={k} kind={k} /> }))}
      />
    </div>
  );
}
