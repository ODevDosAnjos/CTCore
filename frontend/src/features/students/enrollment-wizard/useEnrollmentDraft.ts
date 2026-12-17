import { useEffect, useRef, useState } from "react";
import { saveDraft } from "./api";
import type { DraftStep, SavedDraft } from "./types";

export const DRAFT_STEPS: DraftStep[] = ["STUDENT", "MODALITIES", "SUMMARY"];
export const SAVE_WAIT_MS = 1000;

/**
 * RN-MAT-24 (item 659): guarda no servidor a etapa e os dados do assistente. Grava ao entrar em cada etapa e, em Modalidades e Resumo, 1 s depois
 * da última mudança. A falha não trava a tela: `failed` liga o aviso "Rascunho não salvo" e a próxima mudança tenta de novo. `stop()` corta as
 * gravações antes da conclusão (o servidor apaga o rascunho ao concluir e recusa regravar com 409).
 */
export function useEnrollmentDraft(studentId: string | undefined, stepIndex: number, data: Partial<SavedDraft>, enabled: boolean) {
  const [failed, setFailed] = useState(false);
  const stopped = useRef(false);
  const entered = useRef<DraftStep | null>(null);
  const step = DRAFT_STEPS[stepIndex] ?? null;
  const json = JSON.stringify(data);
  useEffect(() => {
    if (!studentId || !step || !enabled || stopped.current) return;
    const save = () => {
      if (stopped.current) return;
      saveDraft(studentId, step, JSON.parse(json) as Partial<SavedDraft>).then(
        () => setFailed(false),
        () => setFailed(true),
      );
    };
    if (entered.current !== step) {
      entered.current = step;
      save();
      return;
    }
    if (step === "STUDENT") return;
    const timer = setTimeout(save, SAVE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [studentId, step, json, enabled]);
  return {
    failed,
    stop: () => {
      stopped.current = true;
    },
  };
}
