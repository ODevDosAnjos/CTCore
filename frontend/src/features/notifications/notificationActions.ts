import { AlertTriangle, Banknote, Cake, FileText, Lock, Mail, UserPlus, Users, type LucideIcon } from "lucide-react";
import { hrefOf } from "@/routes";
import type { Tone } from "@/components/ui/status-tone";
import type { AppNotification, NotificationType } from "./useNotifications";

// RF-NOT-01: a ficha onde se reenvia o convite; sem o id, a lista do papel. A notificação antiga, sem o papel, segue em Administradores.
function inviteTarget({ role, recordId }: Record<string, unknown> = {}): string {
  const id = typeof recordId === "string" ? recordId : null;
  if (role === "TEACHER") return id ? hrefOf("teacherPanel", { id }) : hrefOf("teachers");
  if (role === "STUDENT") return id ? hrefOf("studentRecord", { id }) : hrefOf("students");
  if (role === "GUARDIAN") return id ? `${hrefOf("studentRecord", { id })}?aba=responsaveis` : hrefOf("students");
  return role === "ADMINISTRATOR" && id ? hrefOf("administratorPanel", { id }) : hrefOf("administrators");
}

// D5: a ação de cada notificação é o botão que leva à tela do objeto; sem tela própria do objeto, a lista da área.
export function notificationTarget(n: Pick<AppNotification, "type" | "refType" | "refId"> & { unitId?: string | null; params?: AppNotification["params"] }): string {
  const student = n.refType === "student" && n.refId ? hrefOf("studentRecord", { id: n.refId }) : hrefOf("students");
  const routes: Record<NotificationType, string> = {
    PAYMENT_RECEIVED: hrefOf("collections"),
    STUDENT_MAJORITY: student,
    EMAIL_PROBLEM: student,
    INVITE_PENDING: inviteTarget(n.params),
    CLOSURE_REQUEST: hrefOf("requests"),
    PORTAL_REQUEST: hrefOf("requests"),
    PAYMENT_PROOF: hrefOf("paymentProofs"),
    PAYMENT_REFUSED: hrefOf("collections"),
    PAYMENT_DISPUTED: hrefOf("collections"),
    // RN-PAG-19: o caso está em "Precisa de Atenção", no Início.
    PAYMENT_DUPLICATE: hrefOf("home"),
    PAYMENT_UNMATCHED: hrefOf("home"),
    // RF-LGP-02: o pedido de exclusão de dados aparece no Início (o painel de pedidos de dados é de outra issue).
    DATA_DELETION_REQUEST: hrefOf("home"),
    // RF-PAG-01: a conexão é da unidade; o aviso leva à aba Cobrança dela (sem unidade, à lista).
    MP_DISCONNECTED: `${hrefOf("academySettings")}?aba=recebimento`,
    SUBSCRIPTION_OVERDUE: hrefOf("subscription"),
    SUBSCRIPTION_INVOICE_DUE: hrefOf("subscription"),
    SUBSCRIPTION_STATUS_CHANGE: hrefOf("subscription"),
    SUBSCRIPTION_COURTESY_ENDING: hrefOf("subscription"),
    SUBSCRIPTION_PRICE_CHANGE: hrefOf("subscription"),
    SUBSCRIPTION_PRICE_CANCELED: hrefOf("subscription"),
    // RF-PNL-08: o aviso importante da plataforma; o texto completo está na faixa do topo do Início.
    PLATFORM_NOTICE: hrefOf("home"),
    MODALITY_REACTIVATED: student,
    PAUSE_ENDED: student,
    // ponytail: a lista de aulas experimentais chega na issue 156, que troca este destino (D6).
    TRIAL_REQUEST: hrefOf("home"),
    // RN-PRO-05: sem refId, para a mesma turma poder avisar de novo; o id dela vem nos parâmetros.
    CLASS_WITHOUT_TEACHER: typeof n.params?.classId === "string" ? hrefOf("classPanel", { id: n.params.classId }) : `${hrefOf("classes")}?withoutActiveHead=true`,
    // RN-INA-12: sem refId, para a mesma modalidade poder avisar de novo; o id do aluno vem nos parâmetros.
    TWO_UNPAID_MONTHS: typeof n.params?.studentId === "string" ? hrefOf("studentRecord", { id: n.params.studentId }) : `${hrefOf("overdue")}?faixa=TWO_UNPAID`,
  };
  return routes[n.type];
}

/** Tempo relativo em minutos, horas ou dias (a data exata vai no `title`). */
export function relativeTime(createdAt: string, now: Date = new Date()): { key: "now" | "minutes" | "hours" | "days"; count: number } {
  const minutes = Math.floor((now.getTime() - new Date(createdAt).getTime()) / 60_000);
  if (minutes < 1) return { key: "now", count: 0 };
  if (minutes < 60) return { key: "minutes", count: minutes };
  if (minutes < 1440) return { key: "hours", count: Math.floor(minutes / 60) };
  return { key: "days", count: Math.floor(minutes / 1440) };
}

// Canvas: quadrado de 32 px colorido por tipo (pagamento verde, comprovante azul, pedido amarelo, problema vermelho, demais neutro).
export const NOTIFICATION_LOOK: Record<NotificationType, { icon: LucideIcon; tone: Tone }> = {
  PAYMENT_RECEIVED: { icon: Banknote, tone: "ok" },
  STUDENT_MAJORITY: { icon: Cake, tone: "neutral" },
  EMAIL_PROBLEM: { icon: Mail, tone: "danger" },
  INVITE_PENDING: { icon: UserPlus, tone: "neutral" },
  CLOSURE_REQUEST: { icon: Lock, tone: "warn" },
  PORTAL_REQUEST: { icon: Users, tone: "warn" },
  PAYMENT_PROOF: { icon: FileText, tone: "info" },
  PAYMENT_REFUSED: { icon: AlertTriangle, tone: "warn" },
  PAYMENT_DISPUTED: { icon: AlertTriangle, tone: "warn" },
  PAYMENT_DUPLICATE: { icon: AlertTriangle, tone: "warn" },
  PAYMENT_UNMATCHED: { icon: AlertTriangle, tone: "warn" },
  DATA_DELETION_REQUEST: { icon: Lock, tone: "warn" },
  MP_DISCONNECTED: { icon: AlertTriangle, tone: "danger" },
  SUBSCRIPTION_OVERDUE: { icon: AlertTriangle, tone: "danger" },
  SUBSCRIPTION_INVOICE_DUE: { icon: FileText, tone: "warn" },
  SUBSCRIPTION_STATUS_CHANGE: { icon: FileText, tone: "warn" },
  SUBSCRIPTION_COURTESY_ENDING: { icon: FileText, tone: "warn" },
  SUBSCRIPTION_PRICE_CHANGE: { icon: FileText, tone: "warn" },
  SUBSCRIPTION_PRICE_CANCELED: { icon: FileText, tone: "warn" },
  PLATFORM_NOTICE: { icon: FileText, tone: "warn" },
  MODALITY_REACTIVATED: { icon: Users, tone: "ok" },
  PAUSE_ENDED: { icon: Users, tone: "ok" },
  TRIAL_REQUEST: { icon: UserPlus, tone: "warn" },
  CLASS_WITHOUT_TEACHER: { icon: Users, tone: "warn" },
  TWO_UNPAID_MONTHS: { icon: AlertTriangle, tone: "warn" },
};
