import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { usePlatformTerms } from "./usePlatformTerms";

export const PLATFORM_TERMS_PATH = "/aceite-documentos";

// RF-PNL-07 (D5): com versão nova dos Termos ou do contrato, o Coordenador vai ao aceite. Não segura a moldura enquanto consulta: o servidor bloqueia as rotas (PLATFORM_TERMS_PENDING).
export function RequirePlatformTerms({ children }: { children: ReactNode }) {
  const terms = usePlatformTerms();
  return terms.data?.items.length ? <Navigate to={PLATFORM_TERMS_PATH} replace /> : <>{children}</>;
}
