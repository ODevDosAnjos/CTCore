/** Leva à página de pagamento: caminho do próprio app vai pelo roteador; endereço do provedor sai do app. */
export function goToCheckout(url: string, navigate: (to: string) => void) {
  if (url.startsWith("/") && !url.startsWith("//")) navigate(url);
  else globalThis.location.assign(url);
}
