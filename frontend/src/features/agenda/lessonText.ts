import type { AgendaLesson } from "./useAgenda";

// D2: a tabela de modalidades não tem cor; ela vem de uma paleta fixa, escolhida pelo id. A cor nunca é a única indicação: a modalidade também vai em texto.
const HUES = [210, 30, 140, 280, 0, 175, 50, 320];
export const modalityHue = (id: string) => HUES[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % HUES.length];

// RF-AGE-03 (D5): o código é traduzido; "Outro" e a aula cancelada por dia sem aula mostram o texto que o servidor guardou.
export function cancelReasonText(lesson: Pick<AgendaLesson, "cancelReason" | "cancelReasonCode">, t: (key: string) => string) {
  return lesson.cancelReasonCode && lesson.cancelReasonCode !== "OTHER" ? t(`agenda.cancelReasons.${lesson.cancelReasonCode}`) : lesson.cancelReason;
}

// RF-AGE-04: a aula avulsa mostra o título no lugar do nome da turma.
export const lessonName = (lesson: Pick<AgendaLesson, "class" | "title">) => lesson.class?.name ?? lesson.title ?? "";

export const modalityColor = (id: string) => `hsl(${modalityHue(id)} 60% 45%)`;
