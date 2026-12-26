import { useTranslation } from "react-i18next";
import { Select } from "@/components/ui/field";
import type { PreviewState } from "./AnnouncementPreviewPanel";
import type { AnnouncementDraft, AnnouncementEditable, AnnouncementTargets } from "./types";

// Valor do destino enviado: CLASS:<turma>, MODALITY:<modalidade>:<unidade>, UNIT:<unidade> ou ORGANIZATION.
export function draftTarget(value: string): Pick<AnnouncementDraft, "targetKind" | "classId" | "modalityId" | "unitId"> | null {
  // STUDENTS:<unidade> (issue 799): os alunos marcados vão à parte, em `studentIds`.
  const [kind, a, b] = value.split(":");
  if (kind === "CLASS" && a) return { targetKind: "CLASS", classId: a };
  if (kind === "MODALITY" && a && b) return { targetKind: "MODALITY", modalityId: a, unitId: b };
  if (kind === "STUDENTS" && a) return { targetKind: "STUDENTS", unitId: a };
  if (kind === "UNIT" && a) return { targetKind: "UNIT", unitId: a };
  return kind === "ORGANIZATION" ? { targetKind: "ORGANIZATION" } : null;
}

export function targetName(targets: AnnouncementTargets, value: string): string {
  const [kind, a] = value.split(":");
  if (kind === "CLASS") return targets.classes.find((c) => c.id === a)?.name ?? "";
  if (kind === "MODALITY") return targets.modalities.find((m) => m.id === a)?.name ?? "";
  if (kind === "UNIT") return targets.units.find((u) => u.id === a)?.name ?? "";
  return "";
}

// Escolha da cascata: `unit` é o id da unidade ou ORGANIZATION; modalidade e turma são opcionais ("" = todas).
export interface TargetChoice {
  unit: string;
  modality: string;
  klass: string;
}

export const ORGANIZATION = "ORGANIZATION";

// RN-COM-01: o Professor só tem turmas (sem unidades nem organização liberadas); aí a cascata é só o campo Turma.
export const classOnly = (targets: AnnouncementTargets) => targets.units.length === 0 && !targets.organization;

export function choiceTarget(targets: AnnouncementTargets, c: TargetChoice): string {
  if (classOnly(targets)) return c.klass ? `CLASS:${c.klass}` : "";
  if (c.unit === ORGANIZATION) return ORGANIZATION;
  if (!c.unit) return "";
  if (c.klass) return `CLASS:${c.klass}`;
  return c.modality ? `MODALITY:${c.modality}:${c.unit}` : `UNIT:${c.unit}`;
}

// Abertura: a URL (turma, unidade ou organização) já vem escolhida; uma só unidade possível (sem "Organização inteira") também (D2).
export function initialChoice(targets: AnnouncementTargets, p: URLSearchParams): TargetChoice {
  const classId = p.get("classId");
  const klass = classId ? targets.classes.find((c) => c.id === classId) : undefined;
  if (klass) return classOnly(targets) ? { unit: "", modality: "", klass: klass.id } : { unit: klass.unitId, modality: klass.modalityId, klass: klass.id };
  if (p.get("kind") === ORGANIZATION && targets.organization) return { unit: ORGANIZATION, modality: "", klass: "" };
  const unitId = p.get("unitId");
  if (unitId && targets.units.some((u) => u.id === unitId)) return { unit: unitId, modality: "", klass: "" };
  const only = !targets.organization && targets.units.length === 1 ? targets.units[0].id : "";
  return { unit: only, modality: "", klass: "" };
}

// Issue 1112 (D2): o destino gravado na cascata; nulo quando já não é oferecido (nunca cai para um mais amplo).
export function savedChoice(targets: AnnouncementTargets, a: AnnouncementEditable): TargetChoice | null {
  if (a.targetKind === "ORGANIZATION") return targets.organization ? { unit: ORGANIZATION, modality: "", klass: "" } : null;
  if (a.targetKind === "CLASS") {
    const c = targets.classes.find((x) => x.id === a.classId);
    return c ? { unit: c.unitId, modality: c.modalityId, klass: c.id } : null;
  }
  if (!targets.units.some((u) => u.id === a.unitId)) return null;
  if (a.targetKind === "UNIT") return { unit: a.unitId!, modality: "", klass: "" };
  return targets.modalities.some((m) => m.id === a.modalityId && m.unitId === a.unitId) ? { unit: a.unitId!, modality: a.modalityId!, klass: "" } : null;
}

function Pick({ id, label, value, onChange, placeholder, children }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{placeholder}</option>
        {children}
      </Select>
    </div>
  );
}

// RF-COM-02: Unidade › Modalidade › Turma, cada lista com só o próprio nome, e a frase de quem recebe logo abaixo.
export function AnnouncementTargetPicker({ targets, choice, preview, onChange }: { targets: AnnouncementTargets; choice: TargetChoice; preview: PreviewState | null; onChange: (c: TargetChoice) => void }) {
  const { t } = useTranslation();
  const only = classOnly(targets);
  const inUnit = !only && !!choice.unit && choice.unit !== ORGANIZATION;
  const modalities = targets.modalities.filter((m) => m.unitId === choice.unit);
  const classes = only ? targets.classes : targets.classes.filter((c) => c.unitId === choice.unit && (!choice.modality || c.modalityId === choice.modality));
  const unitName = targets.units.find((u) => u.id === choice.unit)?.name;
  const modalityName = modalities.find((m) => m.id === choice.modality)?.name;
  const className = targets.classes.find((c) => c.id === choice.klass)?.name;

  let where: string;
  if (choice.unit === ORGANIZATION && !only) where = t("announcements.new.whoGoesOrganization");
  else {
    const parts = [modalityName, className && t("announcements.new.whoGoesClass", { name: className }), unitName].filter(Boolean) as string[];
    where = !parts.length ? "" : only ? t("announcements.new.whoGoesOfClass", { parts: parts.join(", ") }) : t("announcements.new.whoGoesOf", { parts: parts.join(", ") });
  }
  return (
    <div className="flex flex-col gap-3">
      {!only && (
        <Pick id="ann-unit" label={t("announcements.new.unit")} value={choice.unit} placeholder={t("announcements.new.unitPlaceholder")} onChange={(unit) => onChange({ unit, modality: "", klass: "" })}>
          {targets.organization && <option value={ORGANIZATION}>{t("announcements.new.organizationOption")}</option>}
          {targets.units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </Pick>
      )}
      {inUnit && (
        <Pick
          id="ann-modality"
          label={t("announcements.new.modality")}
          value={choice.modality}
          placeholder={t("announcements.new.allModalities")}
          onChange={(modality) => onChange({ ...choice, modality, klass: classes.some((c) => c.id === choice.klass && (!modality || c.modalityId === modality)) ? choice.klass : "" })}
        >
          {modalities.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Pick>
      )}
      {(inUnit || only) && (
        <Pick id="ann-class" label={t("announcements.new.class")} value={choice.klass} placeholder={t(only ? "announcements.new.classPlaceholder" : "announcements.new.allClasses")} onChange={(klass) => onChange({ ...choice, klass })}>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Pick>
      )}
      {where && preview && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {preview.status === "loading" && t("announcements.new.whoGoesLoading")}
          {preview.status === "error" && t("announcements.new.previewError")}
          {preview.status === "ready" && t("announcements.new.whoGoes", { count: preview.data.students, where })}
        </p>
      )}
    </div>
  );
}
