import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { ErrorState, LoadingState } from "@/components/states";

/** Texto de um documento da plataforma (RF-PNL-07): blocos separados por linha em branco; `## ` abre um título. Sempre como texto, nunca HTML. */
export function DocumentTextDialog({ title, body, failed, onRetry, onClose }: { title: string; body?: string; failed?: boolean; onRetry?: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={title} size="lg" fullOnMobile>
      {body === undefined ? (
        failed ? <ErrorState title={t("documentText.loadError")} onRetry={() => onRetry?.()} /> : <LoadingState />
      ) : (
        <div role="region" aria-label={title} tabIndex={0} className="flex flex-col gap-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {body.split(/\n\s*\n/).map((block, i) =>
            block.startsWith("## ") ? (
              <h3 key={i} className="font-semibold">
                {block.slice(3)}
              </h3>
            ) : (
              <p key={i} className="whitespace-pre-line break-words">
                {block}
              </p>
            ),
          )}
        </div>
      )}
    </Modal>
  );
}
