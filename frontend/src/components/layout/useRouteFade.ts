import { useEffect, useRef, type RefObject } from "react";
import { useLocation } from "react-router";

export const ROUTE_FADE_MS = 200;

// RNF-44 (R5, R6): ao trocar o endereço (só o pathname), a área central faz um fade curto, sem remontar os filhos.
// A Web Animations API ignora o CSS de "reduzir movimento": a checagem é explícita.
export function useRouteFade(box: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation();
  const last = useRef(pathname);
  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    const el = box.current;
    if (!el || typeof el.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    el.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: ROUTE_FADE_MS, easing: "ease-out" });
  }, [pathname, box]);
}
