import { Download } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { ForbiddenState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/features/auth/SessionProvider";
import { ApiError, api } from "@/lib/api";
import { DeleteAccountCard } from "./DeleteAccountCard";

// RF-LGP-01: o arquivo é montado no navegador a partir da resposta e salvo por um link criado no código.
function DownloadData() {
  const { t } = useTranslation();
  const { refresh } = useSession();
  const toast = useToast();
  const [phase, setPhase] = useState<"idle" | "preparing" | "forbidden">("idle");

  async function download() {
    setPhase("preparing");
    try {
      const data = await api<unknown>("/auth/data-export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = t("account.privacy.fileName");
      a.click();
      URL.revokeObjectURL(url);
      setPhase("idle");
      toast.success(t("account.privacy.downloaded"));
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 401) void refresh(); // sessão expirada: volta ao login
      else if (status === 403) setPhase("forbidden");
      else {
        setPhase("idle");
        toast.error(t("account.privacy.downloadFailed"));
      }
    }
  }

  if (phase === "forbidden") return <ForbiddenState />;
  return (
    <Button variant="secondary" icon={<Download />} loading={phase === "preparing"} onClick={() => void download()}>
      {t(phase === "preparing" ? "account.privacy.preparing" : "account.portal.download.title")}
    </Button>
  );
}

// A gestão baixa os dados da conta (issue 764). O portal só tem o pedido de exclusão (issue 118); "Baixar meus dados" do portal entra com a issue 117 (RNF-57).
export function PrivacyTab({ portal = false }: { portal?: boolean }) {
  const { t } = useTranslation();
  if (portal) return <DeleteAccountCard />;
  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <Card heading="h2" title={t("account.portal.download.title")}>
        <p className="mb-3 text-sm text-muted-foreground">{t("account.privacy.managementDownload")}</p>
        <DownloadData />
      </Card>
    </div>
  );
}
