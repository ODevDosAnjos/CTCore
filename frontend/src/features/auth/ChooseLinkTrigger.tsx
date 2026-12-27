import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { ChooseLinkPage } from "./ChooseLinkPage";
import { useSession } from "./SessionProvider";

// Página de escolha por cima da casca, sem novo login. Trocar de vínculo leva ao Início do vínculo novo (D2);
// a escolha logo após o login não passa por aqui e mantém o `next`.
export function ChooseLinkDialog({ onClose, onChosen }: { onClose: () => void; onChosen?: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div role="dialog" aria-modal="true" aria-label={t("chooseLink.title")} className="fixed inset-0 z-50 overflow-auto bg-background">
      <ChooseLinkPage
        onChosen={() => {
          onChosen?.();
          navigate("/");
        }}
        onClose={onClose}
      />
    </div>
  );
}

/** Só com mais de um vínculo há o que trocar (D5). */
export function useHasManyLinks() {
  const { state } = useSession();
  return state.status === "ready" && state.session.links.length >= 2;
}

// Botão "Trocar academia ou área" das telas de conta e do "sem acesso"; nas molduras a troca fica no menu do avatar.
export function ChooseLinkTrigger() {
  const { t } = useTranslation();
  const many = useHasManyLinks();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (!many) return null;
  return (
    <>
      <Button ref={button} variant="outline" size="sm" onClick={() => setOpen(true)}>
        {t("chooseLink.trigger")}
      </Button>
      {open && (
        <ChooseLinkDialog
          onClose={() => {
            setOpen(false);
            setTimeout(() => button.current?.focus());
          }}
        />
      )}
    </>
  );
}
