import { useEffect, useRef, useState } from "react";
import { saveDraft } from "./api";
import type { DraftStep, SavedDraft } from "./types";

export const DRAFT_STEPS: DraftStep[] = ["STUDENT", "MODALITIES", "SUMMARY"];
export const SAVE_WAIT_MS = 1000;

/**
 * RN-MAT-24: guarda no servidor, pelo CPF, a etapa e os dados do assistente (sem CPF não grava). Grava ao entrar em Modalidades e no Resumo e,
 * em qualquer etapa, 1 s depois da última mudança. A falha não trava a tela: `failed` liga o aviso "Rascunho não salvo" e a próxima mudança tenta
 * de novo. `stop()` corta as gravações antes da conclusão (o servidor apaga o rascunho ao concluir); `start()` retoma se ela falhar.
 */
export function useEnrollmentDraft(cpf: string | undefined, stepIndex: number, data: Partial<SavedDraft>, enabled: boolean) {
  const [failed, setFailed] = useState(false);
  const stopped = useRef(false);
  const entered = useRef<DraftStep | null>(null);
  const step = DRAFT_STEPS[stepIndex] ?? null;
  const json = JSON.stringify(data);
  useEffect(() => {
    if (!cpf || !step || !enabled || stopped.current) return;
    const save = () => {
      if (stopped.current) return;
      saveDraft(cpf, step, JSON.parse(json) as Partial<SavedDraft>).then(
        () => setFailed(false),
        () => setFailed(true),
      );
    };
    if (step !== "STUDENT" && entered.current !== step) {
      entered.current = step;
      save();
      return;
    }
    entered.current = step;
    const timer = setTimeout(save, SAVE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [cpf, step, json, enabled]);
  return {
    failed,
    stop: () => {
      stopped.current = true;
    },
    start: () => {
      stopped.current = false;
    },
  };
}
