// RN-GRA-06 e D2, D3 (issue 106): espelho de `nextStep` em `GraduationRegistration.java`, usado pela janela e pelo simulado.
export type StepLevel = { id: string; position: number; maxDegree: number };
/** `repeat` é recusado; `skip` e `back` pedem motivo; `first` e `next` não. */
export type Step = "first" | "next" | "skip" | "back" | "repeat";

export function stepKind(levels: StepLevel[], current: { levelId: string; degree: number } | null, levelId: string, degree: number): Step {
  if (!current) return "first";
  const now = levels.find((l) => l.id === current.levelId);
  const target = levels.find((l) => l.id === levelId);
  if (current.levelId === levelId) return degree <= current.degree ? "repeat" : degree === current.degree + 1 ? "next" : "skip";
  if (!now || !target) return "skip";
  if (target.position < now.position) return "back";
  const following = levels.filter((l) => l.position > now.position).sort((a, b) => a.position - b.position)[0];
  return degree === 0 && current.degree >= now.maxDegree && following?.id === levelId ? "next" : "skip";
}
