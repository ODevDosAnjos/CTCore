import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ApiError } from "@/lib/api";
import { hrefOf } from "@/routes";
import { BlockedNotice } from "@/components/ui/blocked-notice";
import { useToast } from "@/components/ui/toast";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/Card";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useUnitModalities } from "./useUnitModalities";
import { ActionError } from "@/components/errors/ActionError";

type Failure = { name: string; classes: { name: string; students: number }[] };

// A recusa 409 manda, por turma, "class" (nome) seguido de "classStudents" (alunos ativos).
function refusedClasses(err: unknown): Failure["classes"] {
  if (!(err instanceof ApiError) || err.code !== "UNIT_MODALITY_IN_USE") return [];
  const classes: Failure["classes"] = [];
  for (const f of err.fields) {
    if (f.field === "class") classes.push({ name: f.message, students: 0 });
    else if (f.field === "classStudents" && classes.length > 0) classes[classes.length - 1].students = Number(f.message) || 0;
  }
  return classes;
}

// RF-MOD-03: modalidades que a unidade oferece. Cada caixa grava na hora, fora do formulário e do "Salvar" da tela.
export function UnitModalitiesSection({ unitId, unitName }: { unitId: string; unitName: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const api = useUnitModalities(unitId);
  const [failed, setFailed] = useState<Failure>();

  function body() {
    if (api.status === "loading") return <LoadingState />;
    if (api.status === "forbidden") return <ForbiddenState />;
    if (!api.listing) return <ErrorState onRetry={api.retry} />;
    const { canManage, items } = api.listing;
    if (items.length === 0) {
      return (
        <EmptyState
          title={t("unitModalities.emptyTitle")}
          text={t("unitModalities.emptyText")}
          action={
            <Link className="min-h-11 py-2 underline" to={`${hrefOf("organizationSettings")}?aba=modalidades`}>
              {t("unitModalities.emptyLink")}
            </Link>
          }
        />
      );
    }
    return (
      <>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((m) => (
            <li key={m.id} className="flex items-start gap-3 rounded-md border border-divider px-3 py-2.5">
              <span className="mt-[3px] flex">
                <Checkbox
                  id={`unit-modality-${m.id}`}
                  aria-describedby={`unit-modality-${m.id}-help`}
                  checked={m.offered}
                  disabled={!canManage}
                  onChange={(e) => {
                    setFailed(undefined);
                    api
                      .setOffered(m.id, e.target.checked)
                      .then(() => toast.success(t("unitModalities.saved")))
                      .catch((err) => {
                        const classes = refusedClasses(err);
                        if (classes.length > 0) setFailed({ name: m.name, classes });
                        else toast.error(<ActionError plain error={err} />);
                      });
                  }}
                />
              </span>
              <div className="min-w-0">
                <label htmlFor={`unit-modality-${m.id}`} className="block break-words text-sm">
                  {m.name}
                </label>
                <p id={`unit-modality-${m.id}-help`} className="text-sm text-muted-foreground">
                  {[
                    t("unitModalities.classes", { count: m.classCount }),
                    t("unitModalities.plans", { count: m.planCount }),
                  ].join(" · ")}
                </p>
              </div>
            </li>
          ))}
        </ul>
        {failed && (
          <div className="mt-3">
            <BlockedNotice
              title={t("unitModalities.inUseTitle", { name: failed.name, unit: unitName })}
              lines={failed.classes.map((c) => t("unitModalities.inUseClass", { name: c.name, students: t(c.students === 1 ? "unitModalities.studentOne" : "unitModalities.studentMany", { count: c.students }) }))}
            >
              <p className="text-muted-foreground">{t("unitModalities.inUseGuidance")}</p>
            </BlockedNotice>
          </div>
        )}
        {!canManage && <p className="mt-2 text-sm text-muted-foreground">{t("unitModalities.readOnly")}</p>}
        <Link className="mt-3 inline-flex min-h-11 items-center text-sm underline" to={`${hrefOf("organizationSettings")}?aba=modalidades`}>
          {t("unitModalities.manageLink")}
        </Link>
      </>
    );
  }

  return (
    <Card heading="h2" title={t("unitModalities.title", { unit: unitName })}>
      {body()}
    </Card>
  );
}
