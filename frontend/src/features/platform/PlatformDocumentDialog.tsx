import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { WriteError } from "./platformWrite";
import { usePlatformDocument, usePublishDocument, type DocumentKind, type PlatformDocument } from "./usePlatformDocuments";

const MAX: Partial<Record<DocumentKind, number>> = { TERMS: 50000, DPA: 50000, PRIVACY: 50000, ENROLLMENT: 20000, IMAGE_USE: 20000 };

// RF-PNL-07: janela de edição de um modelo; publicar cria uma versão nova (o servidor confere tudo de novo).
export function PlatformDocumentDialog({ kind, onClose, onSaved }: { kind: DocumentKind; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const q = usePlatformDocument(kind);
  const title = t("platform.documents.editTitle", { name: t(`platform.documents.names.${kind}`) });
  // Fechar busca de novo: depois de um 409, reabrir traz o texto publicado por outra pessoa.
  const close = () => {
    q.reload();
    onClose();
  };
  if (q.status !== "ready" || !q.data) {
    return (
      <Modal open onOpenChange={(o) => !o && close()} title={title} size="lg">
        {q.status === "loading" ? <LoadingState /> : <ErrorState onRetry={q.reload} />}
      </Modal>
    );
  }
  // A chave recria o formulário quando chega versão nova: o texto nunca fica atrás da baseVersion enviada.
  return <Form key={q.data.version} doc={q.data} title={title} onClose={close} onSaved={onSaved} />;
}

function Form({ doc, title, onClose, onSaved }: { doc: PlatformDocument; title: string; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const publish = usePublishDocument();
  const email = doc.subject !== null;
  const [subject, setSubject] = useState(doc.subject ?? "");
  const [body, setBody] = useState(doc.body);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<ReactNode>("");
  const [busy, setBusy] = useState(false);
  const e = (key: string) => t(`platform.documents.errors.${key}`);
  const max = MAX[doc.kind] ?? 2000;

  function check() {
    const found: Record<string, string> = {};
    if (email && (subject.trim().length === 0 || subject.trim().length > 150)) found.subject = e("subject");
    if (body.trim().length > max || (email ? !body.trim() && doc.body !== "" : body.trim().length < 20)) found.body = e("body");
    else if (body.trim() === doc.body && (!email || subject.trim() === doc.subject)) found.body = e("same");
    return found;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const found = check();
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await publish(doc.kind, { ...(email ? { subject: subject.trim() } : {}), body: body.trim(), baseVersion: doc.version });
    } catch (err) {
      const w = err instanceof WriteError ? err : new WriteError(e("generic"));
      setErrors(w.fields);
      setFailure(Object.keys(w.fields).length > 0 ? "" : w.failure);
      setBusy(false);
      return;
    }
    toast.success(t("platform.documents.published"));
    onSaved();
    onClose();
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      size="lg"
      fullOnMobile
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("platform.documents.cancel")}
          </Button>
          <Button type="submit" form="platform-document-form" loading={busy}>
            {t("platform.documents.publish")}
          </Button>
        </>
      }
    >
      <form id="platform-document-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        {failure && <Banner tone="danger">{failure}</Banner>}
        {email && (
          <Field label={t("platform.documents.subject")} required error={errors.subject}>
            {(c) => <Input {...c} value={subject} maxLength={150} onChange={(ev) => setSubject(ev.target.value)} />}
          </Field>
        )}
        <Field label={t("platform.documents.body")} required={!email || doc.body !== ""} error={errors.body} hint={email ? t("platform.documents.fields", { fields: doc.fields.map((f) => `{${f}}`).join(", ") }) : t("platform.documents.format")}>
          {(c) => <Textarea {...c} rows={email ? 6 : 16} value={body} maxLength={max} onChange={(ev) => setBody(ev.target.value)} />}
        </Field>
        <p className="text-sm text-muted-foreground">{t("platform.documents.versionHint", { version: doc.version + 1 })}</p>
      </form>
    </Modal>
  );
}
