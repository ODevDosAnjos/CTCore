import { useContext } from "react";
import { Link, useInRouterContext } from "react-router";
import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { useOptionalSession } from "@/features/auth/SessionProvider";
import { PermissionsContext } from "@/features/permissions/usePermissions";
import { ApiError, PASSING } from "@/lib/api";
import { canAccess, routeById } from "@/routes";
import { ROUTES, UNEXPECTED } from "./catalog";
import { HowToFix } from "./HowToFix";
import { TraceCode } from "./TraceCode";

/**
 * RNF-61, nível 2: a falha de salvar ou enviar, no lugar da ação. Recebe o erro pego no `catch`.
 * `plain`: sem a faixa, para quem já está num aviso (toast, `Banner` da tela).
 * `message`: texto específico que a tela já tem (só vale para erro previsto). `action`: a saída que a própria tela dá.
 */
export function ActionError({ error, message, action, plain }: { error: unknown; message?: string; action?: { label: string; onClick: () => void }; plain?: boolean }) {
  const { t, i18n } = useTranslation();
  const api = error instanceof ApiError ? error : undefined;
  const code = api?.code ?? "";
  // Sem resposta do servidor não se sabe se gravou (D5).
  const lost = PASSING.includes(code);
  const expected = !lost && !UNEXPECTED.includes(code) && i18n.exists(`apiErrors.${code}.message`);
  const text = lost ? t("actionError.lost") : expected ? (message ?? t(`apiErrors.${code}.message`)) : t("actionError.unexpected");
  const steps = expected ? Object.values(t(`apiErrors.${code}.steps`, { returnObjects: true }) as Record<string, string>) : [];
  const body = (
      <div className="flex flex-col items-start gap-2">
        <p>{text}</p>
        {!lost && !expected && api?.traceId && <TraceCode traceId={api.traceId} />}
        {action ? (
          <Button type="button" variant="secondary" size="sm" className="max-lg:min-h-11" onClick={action.onClick}>
            {action.label}
          </Button>
        ) : (
          expected && <Exit code={code} steps={steps} />
        )}
      </div>
  );
  return plain ? body : <Banner tone="danger">{body}</Banner>;
}

/** Atalho para a tela que resolve, quando o usuário a alcança; senão, "Como resolver". */
function Exit({ code, steps }: { code: string; steps: string[] }) {
  const { t } = useTranslation();
  const inRouter = useInRouterContext();
  const session = useOptionalSession()?.state;
  const permissions = useContext(PermissionsContext)?.permissions;
  const target = ROUTES[code];
  const role = session?.status === "ready" ? session.session.links.find((l) => l.id === session.session.activeLinkId)?.role : undefined;
  if (inRouter && target && canAccess(routeById(target.route), role, permissions))
    return (
      <Button asChild variant="secondary" size="sm" className="max-lg:min-h-11">
        <Link to={{ pathname: routeById(target.route).path, search: target.search }}>{t(`apiErrors.${code}.link`)}</Link>
      </Button>
    );
  return <HowToFix steps={steps} />;
}
