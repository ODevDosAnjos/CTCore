const CONTROL = "input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled)";
const WINDOW = '[role="dialog"]:not([data-state="closed"]), [role="alertdialog"]:not([data-state="closed"])';

/** Os avisos (`role="alert"`) que estão na tela agora: o que já estava antes do envio não é o erro dele. */
export const alertsIn = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[role="alert"]')];

// Grupo de opções não leva `aria-invalid`: quem aponta para o erro é o `aria-describedby` do `fieldset`.
function controlOf(root: ParentNode, mark: HTMLElement) {
  if (!mark.id.endsWith("-erro")) return mark;
  const owner = root.querySelector<HTMLElement>(`[aria-describedby~="${mark.id}"]`);
  return owner?.matches(CONTROL) ? owner : (owner?.querySelector<HTMLElement>(CONTROL) ?? undefined);
}

/**
 * Leva a pessoa ao erro da tentativa que falhou: o primeiro campo com erro recebe o foco e fica no meio da tela (o rodapé fixo
 * não o cobre). Sem erro de campo e com `before`, rola até o primeiro aviso que não estava lá. Com uma janela aberta por cima,
 * só age dentro dela. A rolagem segue o `scroll-behavior` da página, que já respeita `prefers-reduced-motion`.
 */
export function revealError(root: ParentNode, before?: readonly HTMLElement[]) {
  const open = [...document.querySelectorAll<HTMLElement>(WINDOW)].at(-1);
  if (open && !open.contains(root)) {
    if (root !== document) return;
    root = open;
  }
  const mark = root.querySelector<HTMLElement>('[aria-invalid="true"], [id$="-erro"]:not([hidden])');
  if (mark) {
    const control = controlOf(root, mark);
    control?.focus({ preventScroll: true });
    (control ?? mark).scrollIntoView?.({ block: "center" });
  } else if (before) {
    alertsIn(root)
      .find((a) => !before.includes(a))
      ?.scrollIntoView?.({ block: "center" });
  }
}
