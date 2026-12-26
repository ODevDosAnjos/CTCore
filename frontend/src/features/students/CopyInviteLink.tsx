import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import type { InviteLink } from "./types";
import { ActionError } from "@/components/errors/ActionError";

// RN-ACE-26 (issue 730): pede um convite novo e copia o link; o link vale só nesta resposta, então, se o navegador não deixa copiar,
// ele aparece num campo somente leitura (estado local, some ao sair da ficha). Acesso que já não está pendente (409) recarrega a ficha.
export function CopyInviteLink({ path, label, onChanged }: { path: string; label: string; onChanged: () => void }) {
  const { t, i18n } = useTranslation();
  const k = "students.record.guardians.";
  const toast = useToast();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);

  async function copy() {
    setBusy(true);
    setFallback(null);
    try {
      const { link } = await api<InviteLink>(path, { method: "POST" });
      try {
        await navigator.clipboard.writeText(link);
        toast.success(t(`${k}copied`));
      } catch {
        setFallback(link);
      }
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "generic";
      toast.error(i18n.exists(`${k}errors.${code}`) ? t(`${k}errors.${code}`) : <ActionError plain error={e} />);
      if (code === "CONFLICT" || code === "ALREADY_LINKED") onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button writes variant="secondary" className="min-h-11" loading={busy} onClick={() => void copy()}>
          {label}
        </Button>
      </div>
      {fallback && (
        <div className="flex flex-col gap-1">
          <label htmlFor={id} className="text-sm text-muted-foreground">
            {t(`${k}copyFallback`)}
          </label>
          <Input id={id} readOnly value={fallback} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
    </div>
  );
}
