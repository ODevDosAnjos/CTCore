import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CircleHelp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useBelowLg } from "@/components/query/useBelowSm";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";

/** RNF-62: "Como resolver" sem sair da tela. A partir de 1024 px é gaveta; abaixo, painel de baixo (D8). Esc e o botão fecham. */
export function HowToFix({ steps }: { steps: string[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const below = useBelowLg();
  const title = t("actionError.howToFix");
  const list = (
    <ol className="list-decimal space-y-3 pl-5 text-foreground">
      {steps.map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  );
  const trigger = (
    <Button type="button" variant="secondary" size="sm" className="max-lg:min-h-11" icon={<CircleHelp />} onClick={() => setOpen(true)}>
      {title}
    </Button>
  );
  if (!below)
    return (
      <>
        {trigger}
        <Drawer open={open} onOpenChange={setOpen} title={title}>
          {list}
        </Drawer>
      </>
    );
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/40" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col gap-4 overflow-y-auto rounded-t-window bg-background p-4 text-foreground shadow-window">
          <Dialog.Title className="font-heading text-xl font-semibold uppercase">{title}</Dialog.Title>
          {list}
          <Dialog.Close asChild>
            <Button type="button" className="min-h-11">
              {t("common.close")}
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
