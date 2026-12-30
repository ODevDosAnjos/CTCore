import { useTranslation } from "react-i18next";
import { Select } from "@/components/ui/field";
import type { PreviewState } from "./AnnouncementPreviewPanel";
import type { AnnouncementDraft, AnnouncementEditable, AnnouncementTargets } from "./types";

// Valor do destino enviado: CLASS:<turma>, MODALITY:<modalidade>:<unidade> ou ORGANIZATION (a academia inteira).
export function draftTarget(value: string): Pick<AnnouncementDraft, "targetKind" | "classId" | "modalityId" | "unitId"> | null {
  // STUDENTS:<unidade> (issue 799): os alunos marcados vão à parte, em `studentIds`.
  const [kind, a, b] = value.split(":");
  if (kind === "CLASS" && a) return { targetKind: "CLASS", classId: a };
  if (kind === "MODALITY" && a && b) return { targetKind: "MODALITY", modalityId: a, unitId: b };
  if (kind === "STUDENTS" && a) return { targetKind: "STUDENTS", unitId: a };
  return kind === "ORGANIZATION" ? { targetKind: "ORGANIZATION" } : null;
}

export function targetName(targets: AnnouncementTargets, value: string): string {
  const [kind, a] = value.split(":");
  if (kind === "CLASS") return targets.classes.find((c) => c.id === a)?.name ?? "";
  if (kind === "MODALITY") return targets.modalities.find((m) => m.id === a)?.name ?? "";
  return "";
}

// Escolha da cascata: modalidade (`ALL` é a academia inteira; "" é nada escolhido, só na edição de um destino que saiu) e turma ("" = todas).
export interface TargetChoice {
  modality: string;
  klass: string;
}

export const ALL = "ALL";

// RN-COM-01: o Professor só tem turmas (sem academia inteira); aí a cascata é só o campo Turma.
export const classOnly = (targets: AnnouncementTargets) => targets.units.length === 0 && !targets.organization;

export function choiceTarget(targets: AnnouncementTargets, c: TargetChoice): string {
  if (c.klass) return `CLASS:${c.klass}`;
  if (classOnly(targets) || !c.modality) return "";
  if (c.modality === ALL) return ORGANIZATION;
  const unit = targets.modalities.find((m) => m.id === c.modality)?.unitId;
  return unit ? `MODALITY:${c.modality}:${unit}` : "";
}

const ORGANIZATION = "ORGANIZATION";
const whole = (targets: AnnouncementTargets): TargetChoice => ({ modality: targets.organization ? ALL : "", klass: "" });

// Abertura: a turma da URL já vem escolhida; sem ela, a academia inteira.
export function initialChoice(targets: AnnouncementTargets, p: URLSearchParams): TargetChoice {
  const classId = p.get("classId");
  const klass = classId ? targets.classes.find((c) => c.id === classId) : undefined;
  if (klass) return { modality: classOnly(targets) ? "" : klass.modalityId, klass: klass.id };
  return whole(targets);
}

// Issue 1112 (D2): o destino gravado na cascata; nulo quando já não é oferecido (nunca cai para um mais amplo).
export function savedChoice(targets: AnnouncementTargets, a: AnnouncementEditable): TargetChoice | null {
  // O comunicado antigo para a unidade é o da academia inteira: há uma só unidade.
  if (a.targetKind === "ORGANIZATION" || a.targetKind === "UNIT") return targets.organization ? whole(targets) : null;
  if (a.targetKind === "CLASS") {
    const c = targets.classes.find((x) => x.id === a.classId);
    return c ? { modality: c.modalityId, klass: c.id } : null;
  }
  return targets.modalities.some((m) => m.id === a.modalityId && m.unitId === a.unitId) ? { modality: a.modalityId!, klass: "" } : null;
}

function Pick({ id, label, value, onChange, placeholder, children }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {children}
      </Select>
    </div>
  );
}

// RF-COM-02: Modalidade › Turma, cada lista com só o próprio nome, e a frase de quem recebe logo abaixo.
export function AnnouncementTargetPicker({ targets, choice, preview, onChange }: { targets: AnnouncementTargets; choice: TargetChoice; preview: PreviewState | null; onChange: (c: TargetChoice) => void }) {
  const { t } = useTranslation();
  const only = classOnly(targets);
  const modality = choice.modality === ALL ? "" : choice.modality;
  const classes = targets.classes.filter((c) => !modality || c.modalityId === modality);
  const modalityName = targets.modalities.find((m) => m.id === modality)?.name;
  const className = targets.classes.find((c) => c.id === choice.klass)?.name;

  let where: string;
  if (!only && choice.modality === ALL && !choice.klass) where = t("announcements.new.whoGoesOrganization");
  else {
    const parts = [modalityName, className && t("announcements.new.whoGoesClass", { name: className })].filter(Boolean) as string[];
    where = !parts.length ? "" : !modalityName ? t("announcements.new.whoGoesOfClass", { parts: parts.join(", ") }) : t("announcements.new.whoGoesOf", { parts: parts.join(", ") });
  }
  return (
    <div className="flex flex-col gap-3">
      {!only && (
        <Pick
          id="ann-modality"
          label={t("announcements.new.modality")}
          value={choice.modality}
          placeholder={choice.modality ? undefined : t("announcements.new.targetPlaceholder")}
          onChange={(next) => onChange({ modality: next, klass: targets.classes.some((c) => c.id === choice.klass && (next === ALL || c.modalityId === next)) ? choice.klass : "" })}
        >
          <option value={ALL}>{t("announcements.new.allModalities")}</option>
          {targets.modalities.map((m) => (
            <option key={`${m.id}-${m.unitId}`} value={m.id}>
              {m.name}
            </option>
          ))}
        </Pick>
      )}
      {(only || !!choice.modality) && (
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
