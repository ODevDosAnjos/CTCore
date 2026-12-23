import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { EventFormDialog } from "./EventFormDialog";
import { NewLessonDialog } from "./NewLessonDialog";
import { RecessDialog } from "./RecessDialog";
import type { AgendaEvent, EventKind } from "./useAgendaEvents";
import type { LessonDetail } from "./useLesson";

export type NewEventKind = "LESSON" | "SEMINAR" | "MEETING" | "RECESS" | "OTHER";

interface Choice {
  id: string;
  name: string;
}

// RF-AGE-04, RN-AGE-14 (issue 909): "Novo evento" escolhe o tipo (Aula, Seminário, Reunião, Recesso ou Outro; sem "Exame de faixa") e o formulário muda com ele.
// `kinds` é o que o perfil pode criar: o Professor só cria Aula; o Recesso exige a permissão dele.
export function NewEventDialog({
  unit,
  units,
  kinds,
  multi,
  modalities,
  teachers,
  onClose,
  onLesson,
  onEvent,
  onRecess,
}: {
  unit: Choice;
  units: Choice[];
  kinds: NewEventKind[];
  multi: boolean;
  modalities: Choice[];
  teachers: Choice[];
  onClose: () => void;
  onLesson: (created: LessonDetail, notify: boolean) => void;
  onEvent: (created: AgendaEvent, notify: boolean) => void;
  onRecess: () => void;
}) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<NewEventKind>(kinds[0] ?? "LESSON");
  const header =
    kinds.length > 1 ? (
      <ChoiceCards legend={t("agenda.event.kindLegend")} columns={2} value={kind} onChange={(v) => setKind(v as NewEventKind)} options={kinds.map((k) => ({ value: k, label: t(`agenda.event.kinds.${k}`) }))} />
    ) : undefined;
  if (kind === "LESSON") return <NewLessonDialog unit={unit} modalities={modalities} teachers={teachers} header={header} onClose={onClose} onSaved={onLesson} />;
  if (kind === "RECESS") return <RecessDialog units={units} unit={unit} multi={multi} header={header} onClose={onClose} onSaved={onRecess} />;
  return <EventFormDialog key={kind} unit={unit} kind={kind as EventKind} header={header} onClose={onClose} onSaved={onEvent} />;
}
