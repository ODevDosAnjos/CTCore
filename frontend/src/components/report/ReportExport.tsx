import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ActionError } from "@/components/errors/ActionError";
import { Button } from "@/components/ui/button";
import { downloadCsv } from "@/lib/downloadCsv";

export type ReportFile = { fileName: string; header: string[]; rows: string[][] };

/**
 * "Exportar CSV" dos relatórios (RN-REL-07, RN-EXP-01; issue 163): confirma, chama `onExport` (que registra a exportação no servidor
 * e monta o arquivo com os textos da tela) e baixa. Se falhar, a janela fica aberta com o erro.
 */
export function ReportExport({ summary, onExport }: { summary: string; onExport: () => Promise<ReportFile> }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  async function exportCsv() {
    setFailure(null);
    try {
      const { fileName, header, rows } = await onExport();
      downloadCsv(fileName, header, rows);
    } catch (e) {
      setFailure(e);
      throw e; // mantém a janela aberta
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setFailure(null);
          setOpen(true);
        }}
      >
        {t("report.export")}
      </Button>
      <ConfirmDialog open={open} onOpenChange={setOpen} title={t("report.exportTitle")} summary={summary} confirmLabel={t("report.exportConfirm")} onConfirm={exportCsv}>
        {failure !== null && <ActionError error={failure} />}
      </ConfirmDialog>
    </>
  );
}
