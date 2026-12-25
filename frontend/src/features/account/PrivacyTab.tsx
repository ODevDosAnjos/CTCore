import { Download } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CARD_TITLE, Card } from "@/components/Card";
import { ForbiddenState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/features/auth/SessionProvider";
import { usePortalStudents } from "@/features/portal/usePortalRequests";
import { ApiError } from "@/lib/api";
import { downloadJson } from "@/lib/downloadJson";
import { DeleteAccountCard } from "./DeleteAccountCard";
import { ActionError } from "@/components/errors/ActionError";

// RF-LGP-01: o mesmo botão na gestão (dados da conta) e no portal (dados dos alunos, com o erro no lugar e nova tentativa).
function DownloadData({ path, inlineError = false }: { path: string; inlineError?: boolean }) {
  const { t } = useTranslation();
  const { refresh } = useSession();
  const toast = useToast();
  const [failure, setFailure] = useState<unknown>(null);
  const [phase, setPhase] = useState<"idle" | "preparing" | "forbidden" | "error">("idle");

  async function download() {
    setPhase("preparing");
    try {
      await downloadJson(path, t("account.privacy.fileName"));
      setPhase("idle");
      toast.success(t("account.privacy.downloaded"));
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 401) void refresh(); // sessão expirada: volta ao login
      else if (status === 403) setPhase("forbidden");
      else if (inlineError) {
        setFailure(err);
        setPhase("error");
      } else {
        setPhase("idle");
        toast.error(<ActionError plain error={err} />);
      }
    }
  }

  if (phase === "forbidden") return <ForbiddenState />;
  if (phase === "error") return <ActionError error={failure} action={{ label: t("states.retry"), onClick: () => void download() }} />;
  return (
    <Button variant="secondary" icon={<Download />} loading={phase === "preparing"} onClick={() => void download()}>
      {t(phase === "preparing" ? "account.privacy.preparing" : "account.portal.download.title")}
    </Button>
  );
}

// issue 117: sem aluno ligado na academia da sessão não há o que baixar. Enquanto a lista não chega (ou com o termo pendente) o botão fica.
function PortalDownloadCard() {
  const { t } = useTranslation();
  const students = usePortalStudents();
  return (
    <Card heading="h2" title={t("account.portal.download.title")} titleClassName={CARD_TITLE}>
      {students.data?.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("account.privacy.portalEmpty")}</p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("account.privacy.portalDownload")}</p>
          <DownloadData path="/portal/data-export" inlineError />
        </div>
      )}
    </Card>
  );
}

// A gestão baixa os dados da conta (issue 764); o portal baixa os dados de aluno (issue 117) e pede a exclusão (issue 118).
export function PrivacyTab({ portal = false }: { portal?: boolean }) {
  const { t } = useTranslation();
  if (portal)
    return (
      <div className="grid items-start gap-4 md:grid-cols-2">
        <PortalDownloadCard />
        <DeleteAccountCard />
      </div>
    );
  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <Card heading="h2" title={t("account.portal.download.title")}>
        <p className="mb-3 text-sm text-muted-foreground">{t("account.privacy.managementDownload")}</p>
        <DownloadData path="/auth/data-export" />
      </Card>
    </div>
  );
}
