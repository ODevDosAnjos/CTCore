import { Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Card } from "@/components/Card";
import { hrefOf } from "@/routes";
import { SwitchRow } from "./SwitchRow";
import type { Draft, SetDraft } from "./unitDraft";
import { VISIBLE_TEACHER_KEYS } from "./useUnitSettings";

// Seção Permissões do Professor (aba Regras, RF-ORG-04): os interruptores; a faixa lembra o que o Professor nunca vê.
export function UnitTeacherTab({ d, set, unitId }: { d: Draft; set: SetDraft; unitId: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      <Card heading="h2" title={t("unitSettings.teacherTitle")}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t("unitSettings.teacherText")}</p>
          {VISIBLE_TEACHER_KEYS.map((key) => (
            <SwitchRow
              key={key}
              label={t(`unitSettings.teacher.${key}`)}
              description={t(`unitSettings.teacherHelp.${key}`)}
              checked={d.teacher[key]}
              onChange={(v) => set("teacher")({ ...d.teacher, [key]: v })}
            />
          ))}
          <Link className="w-fit text-sm font-medium underline underline-offset-2" to={hrefOf("permissionsTable", { id: unitId })}>
            {t("unitSettings.permissionsLink")}
          </Link>
        </div>
      </Card>
      <div className="flex items-start gap-3 rounded-md border bg-surface-soft px-4 py-3 text-sm">
        <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p>{t("unitSettings.teacherLock")}</p>
      </div>
    </div>
  );
}
