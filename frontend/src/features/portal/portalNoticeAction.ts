import type { NoticeAction } from "./usePortalAnnouncements";

// RF-POR-06 (#1288): para onde o botão do aviso automático leva; todos os endereços já existem. `?cobranca=` abre "Pagar" ou mostra a situação e o recibo (RN-COB-21).
export function portalNoticeAddress({ kind, chargeId, date, studentId }: NoticeAction) {
  const student = `aluno=${studentId}`;
  switch (kind) {
    case "PAY":
    case "CHARGE":
    case "RECEIPT":
    case "FINANCE":
      // Sem uma cobrança só (várias em aberto), o Financeiro do aluno.
      return chargeId ? `/portal/financeiro?cobranca=${chargeId}` : `/portal/financeiro?${student}`;
    case "LESSON":
      return `/portal/agenda?${student}${date ? `&semana=${date}` : ""}`;
    case "AGENDA":
      return `/portal/agenda?${student}`;
    case "REQUESTS":
      return "/portal/pedidos";
    case "GRADUATION":
    case "CONTACT":
      return `/conta?aba=meus-dados&${student}`;
  }
}
