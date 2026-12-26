import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { EditConflictDialog, type Difference } from "@/components/EditConflictDialog";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { useTabParam } from "@/components/ui/useTabParam";
import { AgeRangesTab } from "@/features/age-ranges/AgeRangesTab";
import { useSession } from "@/features/auth/SessionProvider";
import { ModalitiesTab } from "@/features/modalities/ModalitiesTab";
import { TermsTab } from "@/features/terms/TermsTab";
import { ApiError } from "@/lib/api";
import { useEditConflict } from "@/lib/useEditConflict";
import { BrandCard } from "./BrandCard";
import { CoordinationCard } from "./CoordinationCard";
import { OrganizationPane, type Api } from "./OrganizationPane";
import { PaymentAccountsTab } from "./PaymentAccountsTab";
import { RulesTab } from "./RulesTab";
import { badLinks, LINK_KEYS, SocialLinksCard, type Links } from "./SocialLinksCard";
import type { OrganizationView } from "./useOrganization";
import { ActionError } from "@/components/errors/ActionError";

const linksOf = (view: OrganizationView): Links => Object.fromEntries(LINK_KEYS.map((key) => [key, view[key] ?? ""])) as Links;
const sameLinks = (a: Links, b: Links) => LINK_KEYS.every((key) => a[key].trim() === b[key].trim());

// Nome e redes salvam juntos pelo rodapé; a logo envia e remove na hora. As regras têm a aba própria (issue 798) e vão no PATCH como estão.
function OrganizationForm({ view, api, canEdit, onTransferred }: { view: OrganizationView; api: Api; canEdit: boolean; onTransferred: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { save, adopt } = api;
  // Depois da janela de conflito o foco volta ao primeiro campo: Salvar já está desabilitado (a tela não tem mais o que salvar).
  const nameInput = useRef<HTMLInputElement>(null);
  const conflict = useEditConflict(api.fetchCurrent);
  const [name, setName] = useState(view.name);
  const [links, setLinks] = useState<Links>(linksOf(view));
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const nameError = name.trim() === "" ? t("organization.nameRequired") : name.trim().length > 120 ? t("organization.nameTooLong") : undefined;
  const blocked = !!nameError || badLinks(links).length > 0 || busy;
  const dirty = name.trim() !== view.name || !sameLinks(links, linksOf(view));

  function discard() {
    setName(view.name);
    setLinks(linksOf(view));
    setErrors({});
  }

  // Devolve false quando outra pessoa salvou antes (409): a janela de conflito abre e a edição fica como está (RNF-15).
  async function submit(version?: number): Promise<boolean> {
    setBusy(true);
    setErrors({});
    try {
      await save(
        {
          name: name.trim(),
          rules: view.rules,
          ...(Object.fromEntries(LINK_KEYS.map((key) => [key, links[key].trim() || null])) as Record<keyof Links, string | null>),
        },
        version,
      );
      toast.success(t("organization.saved"));
    } catch (e) {
      if (e instanceof ApiError && e.code === "EDIT_CONFLICT") {
        conflict.open();
        return false;
      }
      const fields = e instanceof ApiError ? e.fields : [];
      setErrors(Object.fromEntries(fields.map((f) => [f.field, f.message])));
      toast.error(fields.length ? t("organization.saveError") : <ActionError plain error={e} />);
    } finally {
      setBusy(false);
    }
    return true;
  }

  const shownValue = (v: string) => (v === "" ? t("editConflict.empty") : v);
  function differences(current: OrganizationView): Difference[] {
    const fields: [string, string, string, (v: string) => string][] = [
      [t("organization.name"), name.trim(), current.name, (v) => v],
      ...LINK_KEYS.map((key): [string, string, string, (v: string) => string] => [t(`organization.social.${key}`), links[key].trim(), current[key] ?? "", (v) => v]),
    ];
    return fields
      .filter(([, a, b]) => a !== b)
      .map(([label, a, b, show]) => ({
        label,
        mine: shownValue(show(a)),
        current: shownValue(show(b)),
      }));
  }
  function reload(current: OrganizationView) {
    setName(current.name);
    setLinks(linksOf(current));
    setErrors({});
    adopt(current);
    conflict.close();
  }

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (canEdit && dirty && !blocked) void submit();
      }}
    >
      <BrandCard
        view={view}
        canEdit={canEdit}
        name={name}
        onName={setName}
        nameError={canEdit ? (errors.name ?? nameError) : undefined}
        nameRef={nameInput}
        uploadLogo={api.uploadLogo}
        removeLogo={api.removeLogo}
      />
      <SocialLinksCard links={links} onChange={setLinks} canEdit={canEdit} errors={errors} />
      <CoordinationCard coordinator={view.coordinator} canTransfer={canEdit} onDone={onTransferred} />
      {canEdit && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={!dirty || busy} onClick={discard}>
            {t("organization.discard")}
          </Button>
          <Button type="submit" loading={busy} disabled={!dirty || blocked}>
            {t("organization.save")}
          </Button>
        </div>
      )}
      <EditConflictDialog
        state={conflict.state}
        differences={conflict.state?.status === "ready" ? differences(conflict.state.current) : []}
        busy={busy}
        returnFocusRef={nameInput}
        onRetry={conflict.open}
        onClose={conflict.close}
        onReload={() => conflict.state?.status === "ready" && reload(conflict.state.current)}
        onOverwrite={() => {
          if (conflict.state?.status !== "ready") return;
          void submit(conflict.state.current.version).then((done) => done && conflict.close());
        }}
      />
    </form>
  );
}

function GeneralTab({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  return (
    <OrganizationPane canEdit={canEdit}>
      {(view, api) => <OrganizationForm view={view} api={api} canEdit={canEdit} onTransferred={() => toast.success(t("organization.transfer.done"))} />}
    </OrganizationPane>
  );
}

const TABS = ["geral", "regras", "modalidades", "faixas-etarias", "termos"] as const;
// Recebimento é só do Coordenador (RF-PAG-01): para os demais a aba não existe e `?aba=recebimento` cai na Geral.
const COORDINATOR_TABS = [...TABS, "recebimento"] as const;

// RF-ORG-01: o Coordenador edita; o Administrador só vê (D8). A barreira é o servidor; aqui só se esconde o que não funciona.
export function OrganizationSettingsPage() {
  const { t } = useTranslation();
  const { state } = useSession();
  const session = state.status === "ready" ? state.session : undefined;
  const role = session?.links.find((l) => l.id === session.activeLinkId)?.role;
  const ids: readonly (typeof COORDINATOR_TABS)[number][] = role === "COORDINATOR" ? COORDINATOR_TABS : TABS;
  const [tab, setTab] = useTabParam(ids);
  const content = {
    geral: <GeneralTab canEdit={role === "COORDINATOR"} />,
    regras: <RulesTab canEdit={role === "COORDINATOR"} />,
    modalidades: <ModalitiesTab />,
    "faixas-etarias": <AgeRangesTab />,
    termos: <TermsTab />,
    recebimento: <PaymentAccountsTab />,
  };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("organization.title")} />
      <Tabs
        label={t("organization.tabs.label")}
        value={tab}
        onValueChange={setTab}
        tabs={ids.map((id) => ({
          id,
          label: t(`organization.tabs.${id}`),
          content: content[id],
        }))}
      />
    </div>
  );
}
