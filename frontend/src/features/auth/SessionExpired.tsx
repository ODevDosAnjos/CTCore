import { useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { LoginSteps } from "./LoginPage";
import { useSession, type SessionView } from "./SessionProvider";

/**
 * Issue 1192 (RN-ACE-19): o login em tela cheia por cima da tela, que continua montada com o que foi preenchido.
 * É um `Dialog` para prender o teclado e esconder do leitor de tela o que está atrás, inclusive uma janela aberta.
 */
export function SessionExpired({ email, onSession }: { email: string; onSession: (session: SessionView) => Promise<void> }) {
  const { t } = useTranslation();
  const { clear } = useSession();
  const navigate = useNavigate();
  const content = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Content
          ref={content}
          aria-describedby={undefined}
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-background outline-none"
          onEscapeKeyDown={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            opener.current = document.activeElement as HTMLElement | null;
            content.current?.querySelector<HTMLElement>('input[type="password"]')?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus();
          }}
        >
          <Dialog.Title className="sr-only">{t("auth.expired.title")}</Dialog.Title>
          <LoginSteps
            resume={{
              email,
              onSession,
              onOther: () => {
                navigate("/entrar", { replace: true });
                clear();
              },
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
