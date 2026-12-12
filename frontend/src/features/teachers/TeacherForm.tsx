import { useFormErrors } from "@/components/fields/useFormErrors";
import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CpfField, PhoneField } from "@/components/fields/fields";
import { formatCep, isValidCpf, onlyDigits } from "@/components/fields/masks";
import { STATES } from "@/components/fields/states";
import { Section } from "@/components/Card";
import { Button } from "@/components/ui/button";
import { LogoCropDialog } from "@/features/organization/LogoCropDialog";
import { checkLogoFile, LOGO_TYPES } from "@/features/organization/logoFile";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/features/units/Text";
import { useUnitScope } from "@/features/units/UnitScopeProvider";
import { ApiError } from "@/lib/api";
import {
  createTeacher,
  grantAccess,
  removeTeacherPhoto,
  updateTeacher,
  uploadTeacherPhoto,
  type TeacherDetail,
  type TeacherInput,
  type TeacherOptions,
} from "./useTeachers";
import { Select, Input, Textarea } from "@/components/ui/field";
import { Banner } from "@/components/ui/banner";
import { DegreeCounter } from "@/components/ui/degree-counter";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const BIO_MAX = 300;
type Errors = Record<string, string | undefined>;
type Picked = Record<string, { levelId: string; degree: string }>;
const KNOWN_INVITE = ["ALREADY_LINKED", "STAFF_LIMIT_REACHED", "FORBIDDEN", "CONFLICT"];
const list = (items: string[]) => new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" }).format(items);
// Campo do servidor -> campo da tela.
const FIELD: Record<string, string> = {
  name: "name", email: "email", phone: "phone", bio: "bio", unitIds: "units", modalities: "modalities", consentDeclaredByManagement: "declared",
  cpf: "cpf", postalCode: "postalCode", street: "street", number: "number", complement: "complement", district: "district", city: "city", state: "state",
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

export const TEACHER_FORM_ID = "teacher-form";

// RF-PRO-03: formulário do professor, único para a janela de cadastro e a tela de edição (sem `teacher` cria; com ele edita).
// O servidor reconfere tudo (inclusive alcance). `renderFooter` põe os botões onde cada lugar quer (rodapé da janela ou FormFooter).
export function TeacherForm({ options, teacher, heading, renderFooter, onClose, onSaved }: { options: TeacherOptions; teacher?: TeacherDetail; heading: "h2" | "h3"; renderFooter: (buttons: ReactNode) => ReactNode; onClose: () => void; onSaved: (saved: TeacherDetail) => void }) {
  const { t } = useTranslation();
  const { units } = useUnitScope();
  const fileInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(teacher?.name ?? "");
  const [email, setEmail] = useState(teacher?.email ?? "");
  const [phone, setPhone] = useState(teacher?.phone ?? "");
  const [bio, setBio] = useState(teacher?.bio ?? "");
  const [cpf, setCpf] = useState(teacher?.cpf ?? "");
  const [postalCode, setPostalCode] = useState(formatCep(teacher?.postalCode ?? ""));
  const [street, setStreet] = useState(teacher?.street ?? "");
  const [number, setNumber] = useState(teacher?.number ?? "");
  const [complement, setComplement] = useState(teacher?.complement ?? "");
  const [district, setDistrict] = useState(teacher?.district ?? "");
  const [city, setCity] = useState(teacher?.city ?? "");
  const [state, setState] = useState(teacher?.state ?? "");
  const [unitIds, setUnitIds] = useState(() => (teacher?.units ?? []).map((u) => u.id).filter((id) => units.some((r) => r.id === id)));
  const [picked, setPicked] = useState<Picked>(() => gravadas(teacher, options));
  // RN-PRO-03: desmarcar e marcar de novo antes de salvar devolve o nível e o grau (os da última escolha ou, na edição, os gravados).
  const remembered = useRef<Picked>(gravadas(teacher, options));
  const [consent, setConsent] = useState(teacher?.directoryConsent ?? false);
  const [declared, setDeclared] = useState(teacher?.consentDeclaredByManagement ?? false);
  // O convite de acesso sai junto: ligado por padrão no cadastro; na edição, só sem acesso (nenhum ou encerrado) e desligado (D5).
  const [access, setAccess] = useState(!teacher);
  const canInvite = !teacher || teacher.access === "NONE" || teacher.access === "ENDED";
  const [cropping, setCropping] = useState<File | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [photoNotice, setPhotoNotice] = useState<string>();
  const [serverErrors, setErrors] = useState<Errors>({});
  const [blocking, setBlocking] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Cadastro já salvo, mas foto ou convite pendentes: cada passo pode ser repetido sem salvar de novo (D1).
  const [saved, setSaved] = useState<TeacherDetail>();
  const [photoFailed, setPhotoFailed] = useState(false);
  const [inviteError, setInviteError] = useState<string>();
  const steps = useRef<{ photo: boolean; invite: boolean; latest?: TeacherDetail }>({ photo: false, invite: false });
  const invite = canInvite && access;

  // RN-PRO-09: modalidade que o professor ensina hoje, desmarcada agora, com turma ativa dele (titular ou auxiliar).
  const leaving = (teacher?.modalities ?? [])
    .filter((m) => !picked[m.id])
    .map((m) => {
      const own = (teacher?.classes ?? []).filter((c) => c.modalityId === m.id);
      return { modality: m.name, head: own.filter((c) => c.role === "HEAD"), assistant: own.filter((c) => c.role === "ASSISTANT") };
    })
    .filter((l) => l.head.length + l.assistant.length > 0);

  function toggle(id: string, on: boolean) {
    setPicked((p) => {
      const { [id]: dropped, ...rest } = p;
      if (dropped) remembered.current[id] = dropped;
      return on ? { ...rest, [id]: remembered.current[id] ?? { levelId: "", degree: "0" } } : rest;
    });
  }

  function pickFile(file: File | undefined) {
    if (!file) return;
    const problem = checkLogoFile(file);
    if (problem) return setPhotoNotice(t(problem === "type" ? "teachers.form.photoTypeError" : "teachers.form.photoSizeError"));
    setPhotoNotice(undefined);
    setCropping(file);
  }

  // Erro de campo só depois de tentar salvar, e some quando o valor fica válido (RNF-50); o do servidor vale até o próximo envio.
  const form = useFormErrors(validate);
  const errors: Errors = { ...serverErrors, ...form.visible };

  function validate(): Errors {
    const found: Errors = {};
    const n = name.trim();
    if (n.length < 2 || n.length > 80) found.name = t("teachers.form.nameInvalid");
    if (!email.trim()) found.email = t("teachers.form.emailRequired");
    else if (!EMAIL.test(email.trim())) found.email = t("teachers.form.emailInvalid");
    if (!phone) found.phone = t("teachers.form.phoneRequired");
    if (unitIds.length === 0) found.units = t("administrators.invite.unitsRequired");
    if (consent && !declared) found.declared = t("teachers.form.declaredRequired");
    for (const o of options.modalities) if (o.graduationEnabled && picked[o.id] && !picked[o.id].levelId) found[`level-${o.id}`] = t("teachers.form.levelRequired");
    if (cpf && !isValidCpf(cpf)) found.cpf = t("teachers.form.cpfInvalid");
    // Endereço opcional, mas todo ou nada (só o complemento é opcional).
    if ([postalCode, street, number, complement, district, city, state].some((v) => v.trim())) {
      const required = t("teachers.form.required");
      if (onlyDigits(postalCode).length !== 8) found.postalCode = t("teachers.form.postalCodeInvalid");
      if (!street.trim()) found.street = required;
      if (!number.trim()) found.number = required;
      if (!district.trim()) found.district = required;
      if (!city.trim()) found.city = required;
      if (!STATES.includes(state)) found.state = required;
    }
    return found;
  }

  function input(): TeacherInput {
    return {
      name: name.trim(),
      email: email.trim() || null,
      phone: phone || null,
      bio: bio.trim() || null,
      cpf: cpf || null,
      postalCode: onlyDigits(postalCode) || null,
      street: street.trim() || null,
      number: number.trim() || null,
      complement: complement.trim() || null,
      district: district.trim() || null,
      city: city.trim() || null,
      state: state || null,
      directoryConsent: consent,
      consentDeclaredByManagement: declared,
      unitIds,
      modalities: options.modalities
        .filter((o) => picked[o.id])
        .map((o) => (o.graduationEnabled ? { modalityId: o.id, levelId: picked[o.id].levelId, degree: Number(picked[o.id].degree) } : { modalityId: o.id, levelId: null, degree: null })),
    };
  }

  // Depois do cadastro salvo: foto e convite. Falha mantém o cadastro e deixa repetir só o passo que falhou.
  async function finish(current: TeacherDetail) {
    const s = steps.current;
    s.latest ??= current;
    setPhotoFailed(false);
    setInviteError(undefined);
    let failed = false;
    if (!s.photo) {
      try {
        if (photo) s.latest = await uploadTeacherPhoto(current.id, photo);
        else if (removePhoto && current.photoUrl) s.latest = await removeTeacherPhoto(current.id);
        s.photo = true;
      } catch {
        setPhotoFailed(true);
        failed = true;
      }
    }
    if (invite && !s.invite) {
      try {
        await grantAccess(current.id, unitIds);
        s.invite = true;
      } catch (e) {
        setInviteError(t(`teachers.panel.grant.errors.${e instanceof ApiError && KNOWN_INVITE.includes(e.code) ? e.code : "generic"}`));
        failed = true;
      }
    }
    if (failed) return;
    onClose();
    onSaved(s.latest);
  }

  async function submit() {
    if (!saved) {
      setErrors({});
      if (form.touchAll()) return;
    }
    setBusy(true);
    try {
      let current = saved;
      if (!current) {
        current = teacher ? await updateTeacher(teacher.id, input()) : await createTeacher(input());
        setSaved(current);
      }
      await finish(current);
    } catch (e) {
      const next: Errors = {};
      // RN-PRO-09: modalidade retirada com turma ativa (409): mostra as turmas que impedem.
      const inUse = e instanceof ApiError && e.code === "TEACHER_MODALITY_IN_USE";
      setBlocking(inUse ? e.fields.filter((f) => f.field === "class").map((f) => f.message) : []);
      if (inUse) next.modalities = t("teachers.form.modalityInUse");
      else if (e instanceof ApiError && e.fields.length) for (const f of e.fields) next[FIELD[f.field] ?? "form"] = f.message;
      else next.form = t("teachers.form.error");
      setErrors(next);
    } finally {
      setBusy(false);
    }
  }

  const showsPhoto = !removePhoto && !photo && teacher?.photoUrl;
  const hasPhoto = !!photo || !!showsPhoto;
  const retrying = !!saved && (photoFailed || !!inviteError);
  const first = (teacher?.name ?? name).split(/\s+/)[0];

  const chip = (label: string, checked: boolean, onChange: (on: boolean) => void): ReactNode => (
    <label key={label} className="relative inline-flex min-h-11 cursor-pointer items-center">
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="rounded-full border border-input bg-card px-4 py-2 text-sm peer-checked:border-brand peer-checked:bg-brand peer-checked:text-brand-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">{label}</span>
    </label>
  );

  const k = "teachers.form.";
  const levelOf = (o: TeacherOptions["modalities"][number]) => {
    const sel = picked[o.id];
    const level = o.levels.find((l) => l.id === sel.levelId);
    const error = errors[`level-${o.id}`];
    return (
      <fieldset key={o.id} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-medium">{t(`${k}graduation`, { name: o.name })}</legend>
        <div>
          <label className="flex flex-col gap-1 text-sm">
            {t(`${k}level`, { name: o.name })}
            <Select
              className="min-h-11"
              value={sel.levelId}
              aria-invalid={error ? true : undefined}
              onChange={(e) => setPicked((p) => ({ ...p, [o.id]: { levelId: e.target.value, degree: "0" } }))}
            >
              <option value="">{t(`${k}levelChoose`)}</option>
              {o.levels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </label>
          {error && <p className="text-xs text-danger-foreground">{error}</p>}
        </div>
        {level && level.maxDegree > 0 && (
          <DegreeCounter
            label={t(`${k}degree`, { name: o.name })}
            value={Number(sel.degree) || 0}
            max={level.maxDegree}
            onChange={(n) => setPicked((p) => ({ ...p, [o.id]: { ...p[o.id], degree: String(n) } }))}
          />
        )}
      </fieldset>
    );
  };

  return (
    <>
      <form
        id={TEACHER_FORM_ID}
        noValidate
        className="flex flex-col gap-4"
        aria-busy={busy}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void submit();
        }}
      >
        <fieldset disabled={!!saved} className="flex flex-col gap-4">
          <Section title={t(`${k}sections.data`)} heading={heading}>
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <Text label={t(`${k}name`)} required value={name} onChange={setName} error={errors.name} autoComplete="off" />
                <Text label={t(`${k}email`)} required type="email" value={email} onChange={setEmail} error={errors.email} help={t(`${k}emailHelp`)} autoComplete="off" />
                <div>
                  <PhoneField label={t(`${k}phone`)} required initial={phone} onChange={setPhone} autoComplete="off" />
                  {errors.phone && <p className="text-xs text-danger-foreground">{errors.phone}</p>}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div>
                  <CpfField label={t(`${k}cpf`)} initial={cpf} onChange={setCpf} autoComplete="off" />
                  {errors.cpf && <p className="text-xs text-danger-foreground">{errors.cpf}</p>}
                </div>
              </div>
              <fieldset className="flex flex-col gap-4">
                <legend className="mb-1 text-sm font-medium">{t(`${k}address`)}</legend>
                <p className="text-xs text-muted-foreground">{t(`${k}addressHelp`)}</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                  <Text label={t(`${k}postalCode`)} value={postalCode} onChange={(v) => setPostalCode(formatCep(v))} error={errors.postalCode} inputMode="numeric" autoComplete="off" />
                  <div className="sm:col-span-2">
                    <Text label={t(`${k}street`)} value={street} onChange={setStreet} error={errors.street} autoComplete="off" />
                  </div>
                  <Text label={t(`${k}number`)} value={number} onChange={setNumber} error={errors.number} autoComplete="off" />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                  <Text label={t(`${k}complement`)} value={complement} onChange={setComplement} autoComplete="off" />
                  <Text label={t(`${k}district`)} value={district} onChange={setDistrict} error={errors.district} autoComplete="off" />
                  <Text label={t(`${k}city`)} value={city} onChange={setCity} error={errors.city} autoComplete="off" />
                  <div>
                    <label className="flex flex-col gap-1 text-sm font-medium">
                      {t(`${k}state`)}
                      <Select className="font-normal" value={state} aria-invalid={errors.state ? true : undefined} onChange={(e) => setState(e.target.value)}>
                        <option value="">{t(`${k}stateChoose`)}</option>
                        {STATES.map((uf) => (
                          <option key={uf} value={uf}>
                            {uf}
                          </option>
                        ))}
                      </Select>
                    </label>
                    {errors.state && <p className="text-xs text-danger-foreground">{errors.state}</p>}
                  </div>
                </div>
              </fieldset>
              <div className="flex flex-wrap items-center gap-3">
                {showsPhoto ? (
                  <img src={teacher?.photoUrl ?? ""} alt="" className="size-16 shrink-0 rounded-full object-cover" />
                ) : (
                  <span aria-hidden="true" className="flex size-16 shrink-0 items-center justify-center rounded-full bg-muted text-xl font-semibold">
                    {initials(name || teacher?.name || "")}
                  </span>
                )}
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-medium">{t(`${k}photo`)}</span>
                  <p className="text-sm text-muted-foreground">{photo ? t(`${k}photoChosen`) : t(`${k}photoHint`)}</p>
                  <Input
                    ref={fileInput}
                    type="file"
                    hidden
                    aria-label={t(`${k}photoFile`)}
                    accept={LOGO_TYPES.join(",")}
                    onChange={(e) => {
                      pickFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => fileInput.current?.click()}>
                      {hasPhoto ? t(`${k}photoReplace`) : t(`${k}photoChoose`)}
                    </Button>
                    {hasPhoto && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        onClick={() => {
                          setPhoto(null);
                          setRemovePhoto(true);
                        }}
                      >
                        {t(`${k}photoRemove`)}
                      </Button>
                    )}
                  </div>
                  {photoNotice && <Banner tone="danger">{photoNotice}</Banner>}
                </div>
              </div>
              <div>
                <label htmlFor="teacher-bio" className="block text-sm font-medium">
                  {t(`${k}bio`)}
                </label>
                <Textarea
                  id="teacher-bio"
                  rows={3}
                  className="mt-1"
                  value={bio}
                  onChange={(e) => setBio(e.target.value.slice(0, BIO_MAX))}
                  aria-invalid={errors.bio ? true : undefined}
                />
                <p className="text-right text-xs text-muted-foreground">{t(`${k}bioCount`, { used: bio.length, max: BIO_MAX })}</p>
                {errors.bio && <p className="text-xs text-danger-foreground">{errors.bio}</p>}
              </div>
            </div>
          </Section>
          <Section title={t(`${k}sections.modalities`)} heading={heading}>
            <div className="flex flex-col gap-4">
              <fieldset aria-describedby={errors.modalities ? "teacher-modalities-erro" : undefined}>
                <legend className="mb-1 text-sm font-medium">{t(`${k}modalities`)}</legend>
                {options.modalities.length === 0 && <p className="text-sm text-muted-foreground">{t(`${k}noModalities`)}</p>}
                <div className="flex flex-wrap gap-2">{options.modalities.map((o) => chip(o.name, !!picked[o.id], (on) => toggle(o.id, on)))}</div>
              </fieldset>
              {options.modalities.filter((o) => o.graduationEnabled && picked[o.id]).map(levelOf)}
              {errors.modalities && (
                <p id="teacher-modalities-erro" className="text-xs text-danger-foreground">
                  {errors.modalities}
                </p>
              )}
              {errors.modalities && blocking.length > 0 && (
                <Banner tone="danger">
                  <ul className="list-disc pl-5">
                    {blocking.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </Banner>
              )}
              {leaving.map((l) => (
                <Banner key={l.modality} tone="danger">
                  <p className="font-semibold">{t(`${k}leaves`, { modality: l.modality, name: first })}</p>
                  {l.head.length > 0 && <p>{t(`${k}leavesHead`, { classes: list(l.head.map((c) => c.name)), units: list([...new Set(l.head.map((c) => c.unitName))]) })}</p>}
                  {l.assistant.length > 0 && <p>{t(`${k}leavesAssistant`, { classes: list(l.assistant.map((c) => c.name)), units: list([...new Set(l.assistant.map((c) => c.unitName))]) })}</p>}
                  <p>{t(`${k}leavesHelp`)}</p>
                </Banner>
              ))}
            </div>
          </Section>
          <Section title={t(`${k}sections.units`)} heading={heading}>
            <fieldset aria-describedby={errors.units ? "teacher-units-erro" : "teacher-units-dica"}>
              <legend className="mb-1 text-sm font-medium">{t(`${k}units`)}</legend>
              <div className="flex flex-wrap gap-2">{units.map((u) => chip(u.name, unitIds.includes(u.id), (on) => setUnitIds(on ? [...unitIds, u.id] : unitIds.filter((id) => id !== u.id))))}</div>
              <p id="teacher-units-dica" className="mt-1 text-xs text-muted-foreground">
                {t(`${k}unitsHelp`)}
              </p>
              {errors.units && (
                <p id="teacher-units-erro" className="text-xs text-danger-foreground">
                  {errors.units}
                </p>
              )}
            </fieldset>
          </Section>
          <Section title={t(`${k}sections.access`)} heading={heading}>
            <div className="flex flex-col gap-3">
              <Switch checked={consent} onCheckedChange={setConsent} label={t(`${k}directoryConsent`)} description={t(`${k}directoryHelp`)} />
              {consent && <Checkbox label={t(`${k}declared`)} checked={declared} onChange={(e) => setDeclared(e.target.checked)} />}
              {errors.declared && <p className="text-xs text-danger-foreground">{errors.declared}</p>}
              {teacher && <p className="text-sm">{t(`teachers.panel.accessStates.${teacher.access}`)}</p>}
              {canInvite && <Switch checked={access} onCheckedChange={setAccess} label={t(teacher ? `${k}accessLater` : `${k}access`)} description={t(`${k}accessHelp`)} />}
            </div>
          </Section>
        </fieldset>
        {errors.form && <Banner tone="danger">{errors.form}</Banner>}
        {photoFailed && <Banner tone="danger">{t(`${k}photoUploadError`)}</Banner>}
        {inviteError && (
          <Banner tone="danger">
            <p>{t(`${k}inviteFailed`)}</p>
            <p>{inviteError}</p>
          </Banner>
        )}
        {renderFooter(
          <>
            {retrying ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => {
                  onClose();
                  onSaved(steps.current.latest ?? saved);
                }}
              >
                {photoFailed ? t(`${k}closeWithoutPhoto`) : t("common.close")}
              </Button>
            ) : (
              <Button type="button" variant="ghost" className="min-h-11" onClick={onClose} disabled={busy}>
                {t("common.cancel")}
              </Button>
            )}
            <Button type="submit" form={TEACHER_FORM_ID} className="min-h-11" loading={busy} disabled={leaving.length > 0}>
              {retrying ? (photoFailed ? t(`${k}photoRetry`) : t(`${k}inviteRetry`)) : invite ? t(`${k}saveInvite`) : t(`${k}save`)}
            </Button>
          </>,
        )}
      </form>
      {cropping && (
        <LogoCropDialog
          file={cropping}
          labels={{ title: t(`${k}cropTitle`), hint: t(`${k}cropHint`), preview: t(`${k}cropPreview`), error: t(`${k}photoTypeError`) }}
          onCancel={() => setCropping(null)}
          onConfirm={async (blob) => {
            setPhoto(blob);
            setRemovePhoto(false);
            setCropping(null);
          }}
        />
      )}
    </>
  );
}

// Nível e grau já gravados de cada modalidade que o formulário oferece (ponto de partida de \`picked\` e de \`remembered\`).
function gravadas(teacher: TeacherDetail | undefined, options: TeacherOptions): Picked {
  return Object.fromEntries(
    (teacher?.modalities ?? [])
      .filter((m) => options.modalities.some((o) => o.id === m.id))
      .map((m) => [m.id, { levelId: m.levelId ?? "", degree: String(m.degree ?? 0) }]),
  );
}
