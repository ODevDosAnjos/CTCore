// Aviso entre a aba Cobrança e a faixa vermelha da moldura (RF-PAG-01): quem muda a conexão avisa, a faixa lê de novo sem recarregar a página.
const EVENT = "ctcore:payment-connection-changed";

export const notifyPaymentConnection = () => window.dispatchEvent(new Event(EVENT));

export function onPaymentConnectionChange(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
