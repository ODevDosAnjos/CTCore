import { useState } from "react";
import { Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

/** RNF-61: código de rastreio curto (começo do traceId, que se acha nos logs), só no erro inesperado. */
export function TraceCode({ traceId }: { traceId: string }) {
  const { t } = useTranslation();
  const code = traceId.slice(0, 8);
  const [copied, setCopied] = useState(false);
  const copy = () => void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {});
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
      <p>
        {t("systemError.code")} <code className="select-all font-mono">{code}</code>
      </p>
      <Button type="button" variant="secondary" size="sm" className="max-lg:min-h-11" icon={<Copy />} onClick={copy}>
        {t("systemError.copy")}
      </Button>
      <span role="status">{copied ? t("systemError.copied") : ""}</span>
    </div>
  );
}
