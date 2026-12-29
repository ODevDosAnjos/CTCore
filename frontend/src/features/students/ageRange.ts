import type { TFunction } from "i18next";
import { fitsAge, type ClassChoice } from "./modalityDialogSummary";

/** RN-MAT-23: o que a gestão viu ao confirmar uma turma fora da faixa etária (espelha AgeConfirmation do OpenAPI). */
export interface AgeConfirmation {
  classId: string;
  studentAge: number;
  minAge: number;
  maxAge: number | null;
}

const sameAge = (a: AgeConfirmation, b: AgeConfirmation) => a.classId === b.classId && a.studentAge === b.studentAge && a.minAge === b.minAge && a.maxAge === b.maxAge;

/** A marca vale só enquanto turma, idade e faixa forem as mesmas: mudou qualquer uma, ela cai sozinha. */
export const isConfirmed = (warning: AgeConfirmation, confirmed: AgeConfirmation[] = []): boolean => confirmed.some((c) => sameAge(c, warning));

export const pendingAge = (warnings: AgeConfirmation[], confirmed?: AgeConfirmation[]): boolean => warnings.some((w) => !isConfirmed(w, confirmed));

export const toggleAge = (confirmed: AgeConfirmation[] = [], warning: AgeConfirmation, on: boolean): AgeConfirmation[] => {
  const others = confirmed.filter((c) => c.classId !== warning.classId);
  return on ? [...others, warning] : others;
};

/** Um aviso por turma escolhida fora da faixa; sem a idade ou sem a turma na lista não há aviso, e o servidor continua pedindo a confirmação. */
export function ageWarnings(age: number | undefined, classes: ClassChoice[], ids: string[]): AgeConfirmation[] {
  return ids.flatMap((id) => {
    const range = classes.find((c) => c.id === id)?.ageRange;
    if (age === undefined || !range || fitsAge(age, range)) return [];
    return [{ classId: id, studentAge: age, minAge: range.minAge, maxAge: range.maxAge }];
  });
}

/** "13 a 17", ou "18 ou mais" sem idade máxima. */
export const ageRangeLabel = (t: TFunction, minAge: number, maxAge: number | null): string =>
  maxAge === null ? t("students.ageRange.from", { min: minAge }) : t("students.ageRange.between", { min: minAge, max: maxAge });

/** "Fora da faixa etária da turma: 12 anos, faixa 13 a 17"; com `name`, o nome da turma vem antes. */
export function ageText(t: TFunction, w: AgeConfirmation, name?: string): string {
  const range = ageRangeLabel(t, w.minAge, w.maxAge);
  return name ? t("students.ageRange.named", { count: w.studentAge, range, name }) : t("students.ageRange.warning", { count: w.studentAge, range });
}
