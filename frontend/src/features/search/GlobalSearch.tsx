import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Search, X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { formatMoney } from "@/components/fields/masks";
import { useSession } from "@/features/auth/SessionProvider";
import { useOptionalPermissions } from "@/features/permissions/usePermissions";
import { hrefOf } from "@/routes";
import { cn } from "@/lib/utils";
import type { SearchResult } from "./types";
import { popularScreens, quickActions, searchScreens } from "./searchScreens";
import { MIN_TERM, useGlobalSearch } from "./useGlobalSearch";

interface Entry {
  key: string;
  group: "popular" | "quick" | "people" | "classes" | "charges" | "screens";
  to: string;
  title: string;
  line?: string;
  photo?: { name: string; url: string | null };
  all?: boolean;
}

const LIMIT = 5;
const GROUPS = ["popular", "quick", "people", "classes", "charges", "screens"] as const;
const LISTS = { people: "students", classes: "classes", charges: "collections" } as const;

// "Ver todos" só com termo por nome: CPF, e-mail e telefone não vão para o endereço, e as listas só filtram por nome (D3).
const byName = (term: string) => !/[\d@]/.test(term);

function entriesOf(data: SearchResult | undefined, term: string, t: (key: string, o?: Record<string, unknown>) => string): Entry[] {
  if (!data) return [];
  const out: Entry[] = [];
  const seeAll = (group: "people" | "classes" | "charges", total: number) => {
    if (total > LIMIT && byName(term)) out.push({ key: `${group}-all`, group, all: true, title: t("search.seeAll"), to: `${hrefOf(LISTS[group])}?q=${encodeURIComponent(term)}` });
  };
  for (const p of data.people) {
    const parts =
      p.type === "STUDENT" ? [t("search.roles.STUDENT"), p.age === null ? null : t("search.age", { count: p.age })]
      : p.type === "GUARDIAN" ? [t("search.guardianOf", { student: p.studentName })]
      : [t("search.roles.TEACHER")];
    const to = p.type === "TEACHER" ? hrefOf("teacherPanel", { id: p.id }) : hrefOf("studentRecord", { id: p.type === "GUARDIAN" ? p.studentId! : p.id });
    out.push({ key: `${p.type}-${p.id}`, group: "people", to, title: p.name, line: parts.filter(Boolean).join(" · "), photo: { name: p.name, url: p.photoUrl } });
  }
  seeAll("people", data.peopleTotal);
  for (const c of data.classes) out.push({ key: `class-${c.id}`, group: "classes", to: hrefOf("classPanel", { id: c.id }), title: c.name, line: c.modalityName });
  seeAll("classes", data.classesTotal);
  for (const c of data.charges) {
    const what = c.description ?? (c.referenceMonth ? `${c.referenceMonth.slice(5, 7)}/${c.referenceMonth.slice(0, 4)}` : null);
    out.push({
      key: `charge-${c.id}`,
      group: "charges",
      to: hrefOf("chargePanel", { id: c.id }),
      title: c.studentName,
      line: [what, formatMoney(c.amountCents), t(`charges.status.${c.status}`)].filter(Boolean).join(" · "),
    });
  }
  seeAll("charges", data.chargesTotal);
  return out;
}

// RF-BUS-01: busca global da gestão. O campo da barra (desktop) e o ícone (celular) abrem a mesma janela; Ctrl+K também.
export function GlobalSearch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { state } = useSession();
  const value = useOptionalPermissions();
  const permissions = value?.permissions;
  const functions = value?.functions;
  const role = state.status === "ready" ? state.session.links.find((l) => l.id === state.session.activeLinkId)?.role : undefined;
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [active, setActive] = useState(0);
  const field = useRef<HTMLButtonElement>(null);
  const icon = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const list = useRef<HTMLDivElement>(null);

  const show = () => {
    // Volta o foco ao que a pessoa vê na barra: o campo no desktop, o ícone no celular.
    back.current = [field.current, icon.current].find((el) => el && el.offsetParent !== null) ?? field.current;
    setOpen(true);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const search = useGlobalSearch(term);
  const trimmed = term.trim();
  // RF-BUS-02: abaixo do mínimo da busca (vazio ou 1 letra) a janela mostra os atalhos.
  const shortcuts = trimmed.length < MIN_TERM;
  const screens = useMemo(() => searchScreens(trimmed, role, permissions, t, functions), [trimmed, role, permissions, t, functions]);
  const entries = useMemo<Entry[]>(() => {
    if (shortcuts) {
      const item = (group: "popular" | "quick") => (s: { id: string; label: string; href: string }) => ({ key: `${group}-${s.id}`, group, to: s.href, title: s.label });
      return [...popularScreens(role, permissions, t).map(item("popular")), ...quickActions(role, permissions, t).map(item("quick"))];
    }
    return [...entriesOf(search.data, trimmed, t), ...screens.map((s) => ({ key: `screen-${s.id}`, group: "screens" as const, to: s.href, title: s.label }))];
  }, [shortcuts, role, permissions, search.data, trimmed, screens, t]);
  const at = Math.min(active, Math.max(entries.length - 1, 0));
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [at]);

  const close = (next: boolean) => {
    setOpen(next);
    if (!next) setTerm("");
  };
  const go = (entry: Entry | undefined) => {
    if (!entry) return;
    close(false);
    navigate(entry.to);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!entries.length) return;
    if (e.key === "ArrowDown") setActive((at + 1) % entries.length);
    else if (e.key === "ArrowUp") setActive((at - 1 + entries.length) % entries.length);
    else if (e.key === "Enter") go(entries[at]);
    else return;
    e.preventDefault();
  };

  const typed = trimmed.length >= MIN_TERM;
  const forbidden = search.status === "forbidden";
  const body = (() => {
    if (shortcuts && !entries.length) return <p className="px-4 py-6 text-sm text-muted-foreground">{t("search.hint")}</p>;
    if (!shortcuts && forbidden) return <ForbiddenState variant="card" />;
    if (!shortcuts && search.status === "error") return <ErrorState variant="card" onRetry={search.reload} />;
    if (entries.length === 0) {
      if (typed && search.status !== "ready") return <LoadingState variant="card" text={t("search.loading")} />;
      return <EmptyState variant="card" title={t("search.emptyTitle")} text={t("search.emptyText")} />;
    }
    return (
      <>
        <div id="busca-lista" ref={list} role="listbox" aria-label={t("search.resultsLabel")} className="flex flex-col gap-2 p-2">
          {GROUPS.map((g) => {
            const mine = entries.filter((e) => e.group === g);
            if (!mine.length) return null;
            return (
              <div key={g} role="group" aria-labelledby={`busca-${g}`}>
                <p id={`busca-${g}`} className="px-2 py-1 text-xs font-semibold uppercase text-muted-foreground">
                  {t(`search.groups.${g}`)}
                </p>
                {mine.map((e) => {
                  const index = entries.indexOf(e);
                  return (
                    <div
                      key={e.key}
                      id={`busca-${e.key}`}
                      role="option"
                      aria-selected={index === at}
                      aria-label={e.all ? t("search.seeAllLabel", { group: t(`search.groups.${g}`) }) : undefined}
                      onClick={() => go(e)}
                      onMouseMove={() => at !== index && setActive(index)}
                      className={cn("flex cursor-pointer items-center gap-3 rounded-md px-2 py-2", index === at && "bg-accent", e.all && "text-sm font-medium text-primary")}
                    >
                      {e.photo && <Avatar name={e.photo.name} photoUrl={e.photo.url} decorative />}
                      <div className="min-w-0">
                        <p className={cn("truncate", !e.all && "text-sm font-medium")}>{e.title}</p>
                        {e.line && <p className="truncate text-xs text-muted-foreground">{e.line}</p>}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
        {shortcuts && trimmed && <p className="px-4 pb-4 text-sm text-muted-foreground">{t("search.hint")}</p>}
        {typed && search.status === "loading" && <LoadingState variant="card" text={t("search.loading")} />}
      </>
    );
  })();

  return (
    <>
      <div className="hidden min-w-0 flex-[2] justify-center md:flex">
        <button
          ref={field}
          type="button"
          onClick={show}
          className="relative flex h-10 w-full max-w-xl items-center rounded-md border border-input bg-card pl-9 pr-3 text-left text-sm text-muted-foreground hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2" />
          <span className="min-w-0 flex-1 truncate">{t("search.placeholder")}</span>
          <kbd aria-hidden="true" className="ml-2 shrink-0 rounded border px-1.5 text-xs">{t("search.shortcut")}</kbd>
        </button>
      </div>
      <Button ref={icon} variant="ghost" size="icon" className="shrink-0 md:hidden" aria-label={t("search.open")} onClick={show}>
        <Search aria-hidden="true" />
      </Button>
      <Modal open={open} onOpenChange={close} title={t("search.title")} headless fullOnMobile returnFocusRef={back} className="sm:max-w-xl sm:top-[15%] sm:-translate-y-0">
        <div className="-m-4 flex h-full flex-col">
          <div className="flex items-center gap-2 border-b border-divider px-3 py-2">
            <Button variant="ghost" size="icon" className="sm:hidden" aria-label={t("search.close")} onClick={() => close(false)}>
              <ArrowLeft aria-hidden="true" />
            </Button>
            <Search aria-hidden="true" className="hidden size-4 shrink-0 text-muted-foreground sm:block" />
            <input
              type="text"
              role="combobox"
              aria-label={t("search.label")}
              aria-expanded={entries.length > 0}
              aria-controls="busca-lista"
              aria-activedescendant={entries[at] ? `busca-${entries[at].key}` : undefined}
              autoComplete="off"
              placeholder={t("search.placeholder")}
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              className="h-10 min-w-0 flex-1 bg-transparent text-sm placeholder:text-muted-foreground focus-visible:outline-none"
            />
            <Button variant="ghost" size="icon" className="max-sm:hidden" aria-label={t("search.close")} onClick={() => close(false)}>
              <X aria-hidden="true" />
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
        </div>
      </Modal>
    </>
  );
}
