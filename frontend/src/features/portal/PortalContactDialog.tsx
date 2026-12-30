import { useFormErrors } from "@/components/fields/useFormErrors";
import { useState } from "react";
import { Select } from "@/components/ui/field";
import { useTranslation } from "react-i18next";
import { PhoneField } from "@/components/fields/fields";
import { formatCep, isValidPhone, onlyDigits } from "@/components/fields/masks";
import { addressBody, addressErrors, hasAddress } from "@/components/forms/address";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Text } from "@/features/units/Text";
import { ApiError } from "@/lib/api";
import { savePortalContact, type InfoPersonal } from "./usePortalInfo";
import { ActionError } from "@/components/errors/ActionError";

const STATES = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
type Errors = Record<string, string>;

// RN-ALU-11, RN-ALU-03: só telefone, endereço e contato de emergência; as mesmas regras do cadastro, conferidas de novo no servidor (422 por campo).
export function PortalContactDialog({ studentId, personal, onClose, onSaved }: { studentId: string; personal: InfoPersonal; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "portalInfo.contact.";
  const { address: a, emergency: e } = personal;
  const [phone, setPhone] = useState(onlyDigits(personal.phone ?? ""));
  const [postalCode, setPostalCode] = useState(formatCep(a.postalCode ?? ""));
  const [street, setStreet] = useState(a.street ?? "");
  const [number, setNumber] = useState(a.number ?? "");
  const [complement, setComplement] = useState(a.complement ?? "");
  const [district, setDistrict] = useState(a.district ?? "");
  const [city, setCity] = useState(a.city ?? "");
  const [state, setState] = useState(a.state ?? "");
  const address = { postalCode, street, number, complement, district, city, state };
  const clearAddress = () => [setPostalCode, setStreet, setNumber, setComplement, setDistrict, setCity, setState].forEach((set) => set(""));
  const [emergencyName, setEmergencyName] = useState(e.name ?? "");
  const [emergencyRelationship, setEmergencyRelationship] = useState(e.relationship ?? "");
  const [emergencyPhone, setEmergencyPhone] = useState(onlyDigits(e.phone ?? ""));
  const [serverErrors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  function validate(): Errors {
    const found: Errors = { ...addressErrors(address, { required: t(`${k}required`), postalCode: t(`${k}postalCodeInvalid`) }) };
    if (phone && !isValidPhone(phone)) found.phone = t("fields.phoneInvalid");
    if (emergencyPhone && !isValidPhone(emergencyPhone)) found.emergencyPhone = t("fields.phoneInvalid");
    const filled = [emergencyName.trim(), emergencyRelationship.trim(), emergencyPhone].filter(Boolean).length;
    if (filled > 0 && filled < 3) found.emergencyName = t(`${k}emergencyAll`);
    return found;
  }

  // Erro de campo só depois de tentar enviar, e some quando o valor fica válido (RNF-50); o do servidor vale até o próximo envio.
  const form = useFormErrors(validate);
  const errors: Errors = { ...serverErrors, ...form.visible };

  async function submit() {
    setErrors({});
    setFailure(null);
    const invalid = form.touchAll();
    if (invalid) return;
    setBusy(true);
    try {
      await savePortalContact(studentId, {
        phone: phone || null,
        ...addressBody(address),
        emergencyName: emergencyName.trim() || null,
        emergencyRelationship: emergencyRelationship.trim() || null,
        emergencyPhone: emergencyPhone || null,
      });
      toast.success(t(`${k}saved`));
      onSaved();
      onClose();
    } catch (err) {
      const fields = err instanceof ApiError && err.status === 422 ? err.fields : [];
      if (fields.length > 0) setErrors(Object.fromEntries(fields.map((f) => [f.field, t(`${k}invalid`)])));
      else setFailure(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      title={t(`${k}title`)}
      size="md"
      fullOnMobile
      footer={
        <>
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            {t(`${k}cancel`)}
          </Button>
          <Button type="submit" form="portal-contact-form" loading={busy}>
            {t(`${k}save`)}
          </Button>
        </>
      }
    >
      <form
        id="portal-contact-form"
        noValidate
        className="flex flex-col gap-4"
        aria-busy={busy}
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!busy) void submit();
        }}
      >
        {failure != null && <ActionError error={failure} />}
        <div>
          <PhoneField label={t(`${k}phone`)} initial={phone} onChange={setPhone} autoComplete="tel" />
          {errors.phone && (
            <p role="alert" className="text-sm text-danger-foreground">
              {errors.phone}
            </p>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{t("address.help")}</p>
        <Text label={t(`${k}postalCode`)} value={postalCode} onChange={(v) => setPostalCode(formatCep(v))} error={errors.postalCode} inputMode="numeric" autoComplete="postal-code" />
        <fieldset className="flex flex-col gap-3">
          <legend className="text-sm font-medium">{t(`${k}address`)}</legend>
          <Text label={t(`${k}street`)} value={street} onChange={setStreet} error={errors.street} autoComplete="address-line1" />
          <div className="grid grid-cols-2 gap-3">
            <Text label={t(`${k}number`)} value={number} onChange={setNumber} error={errors.number} />
            <Text label={t(`${k}district`)} value={district} onChange={setDistrict} error={errors.district} />
            <Text label={t(`${k}city`)} value={city} onChange={setCity} error={errors.city} />
            <div>
              <label htmlFor="pc-state" className="block text-sm font-medium">
                {t(`${k}state`)}
              </label>
              <Select id="pc-state" value={state} aria-invalid={!!errors.state || undefined} onChange={(ev) => setState(ev.target.value)}>
                <option value="">{t(`${k}stateChoose`)}</option>
                {STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
              {errors.state && <p className="text-sm text-danger-foreground">{errors.state}</p>}
            </div>
          </div>
        </fieldset>
        <Text label={t(`${k}complement`)} value={complement} onChange={setComplement} error={errors.complement} />
        {hasAddress(address) && (
          <Button type="button" variant="ghost" size="sm" className="self-start" onClick={clearAddress}>
            {t("address.clear")}
          </Button>
        )}
        <fieldset className="flex flex-col gap-3">
          <legend className="text-sm font-medium">{t(`${k}emergency`)}</legend>
          <Text label={t(`${k}emergencyName`)} value={emergencyName} onChange={setEmergencyName} error={errors.emergencyName} />
          <Text label={t(`${k}emergencyRelationship`)} value={emergencyRelationship} onChange={setEmergencyRelationship} error={errors.emergencyRelationship} />
          <div>
            <PhoneField label={t(`${k}emergencyPhone`)} initial={emergencyPhone} onChange={setEmergencyPhone} />
            {errors.emergencyPhone && (
              <p role="alert" className="text-sm text-danger-foreground">
                {errors.emergencyPhone}
              </p>
            )}
          </div>
        </fieldset>
        <p className="text-xs text-muted-foreground">{t(`${k}note`)}</p>
      </form>
    </Modal>
  );
}
