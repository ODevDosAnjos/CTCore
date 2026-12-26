import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { WriteError } from "./platformWrite";
import { usePlatformCatalogActions, type PlatformModalityRequest } from "./usePlatformCatalog";

// RF-PNL-05: janelas "Nova modalidade" e "Incluir no catálogo" (com o nome do pedido, editável).
export function PlatformModalityDialog({ request, onClose, onSaved }: { request: PlatformModalityRequest | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const actions = usePlatformCatalogActions();
  const [name, setName] = useState(request?.name ?? "");
  const [error, setError] = useState("");
  const [failure, setFailure] = useState<ReactNode>("");
  const [busy, setBusy] = useState(false);
  const mode = request ? "include" : "create";

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const clean = name.trim();
    setFailure("");
    if (clean.length < 2 || clean.length > 60) return setError(t("platform.catalog.errors.nameLength"));
    setError("");
    setBusy(true);
    try {
      await actions.create(clean, request?.id);
    } catch (e) {
      const w = e instanceof WriteError ? e : new WriteError(t("platform.catalog.errors.generic"));
      setError(w.fields.name ?? "");
      setFailure(w.fields.name ? "" : w.failure);
      setBusy(false);
      return;
    }
    toast.success(t(`platform.catalog.${mode}.done`));
    onSaved();
    onClose();
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t(`platform.catalog.${mode}.title`)}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="platform-modality-form" loading={busy}>
            {t(`platform.catalog.${mode}.confirm`)}
          </Button>
        </>
      }
    >
      <form id="platform-modality-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {failure && <Banner tone="danger">{failure}</Banner>}
        <p className="text-sm text-muted-foreground">{t(`platform.catalog.${mode}.summary`)}</p>
        <Field label={t("platform.catalog.nameLabel")} required error={error || undefined}>
          {(c) => <Input {...c} value={name} maxLength={60} autoComplete="off" onChange={(ev) => setName(ev.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
