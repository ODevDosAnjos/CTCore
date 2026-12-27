import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { WriteError } from "./platformWrite";
import { usePlatformTeamActions, type TeamMember } from "./usePlatformTeam";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// RF-PNL-11: janela "Convidar para a equipe".
export function PlatformTeamDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const actions = usePlatformTeamActions();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamMember["role"]>("SUPPORT");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<ReactNode>("");
  const [busy, setBusy] = useState(false);
  const e = (key: string) => t(`platform.team.errors.${key}`);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const found: Record<string, string> = {};
    if (!name.trim()) found.name = e("name");
    if (!EMAIL.test(email.trim())) found.email = e("emailFormat");
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await actions.invite({ name: name.trim(), email: email.trim(), role });
    } catch (err) {
      const w = err instanceof WriteError ? err : new WriteError(e("generic"));
      setErrors(w.fields);
      setFailure(Object.keys(w.fields).length > 0 ? "" : w.failure);
      setBusy(false);
      return;
    }
    toast.success(t("platform.team.invited"));
    onSaved();
    onClose();
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("platform.team.inviteTitle")}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("platform.team.cancel")}
          </Button>
          <Button type="submit" form="platform-team-form" disabled={busy}>
            {t("platform.team.submit")}
          </Button>
        </>
      }
    >
      <form id="platform-team-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {failure && <Banner tone="danger">{failure}</Banner>}
        <Banner tone="info">{t("platform.team.twoFactorNotice")}</Banner>
        <Field label={t("platform.team.fields.name")} required error={errors.name}>
          {(c) => <Input {...c} value={name} maxLength={120} autoComplete="off" onChange={(ev) => setName(ev.target.value)} />}
        </Field>
        <Field label={t("platform.team.fields.email")} required error={errors.email}>
          {(c) => <Input {...c} type="email" value={email} maxLength={254} autoComplete="off" onChange={(ev) => setEmail(ev.target.value)} />}
        </Field>
        <Field label={t("platform.team.fields.role")} required error={errors.role}>
          {(c) => (
            <Select {...c} value={role} onChange={(ev) => setRole(ev.target.value as TeamMember["role"])}>
              <option value="SUPPORT">{t("platform.roles.SUPPORT")}</option>
              <option value="OWNER">{t("platform.roles.OWNER")}</option>
            </Select>
          )}
        </Field>
      </form>
    </Modal>
  );
}
