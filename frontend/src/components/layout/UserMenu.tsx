import { ArrowLeftRight, ChevronDown, LogOut, Moon, Sun, UserRound } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Avatar } from "@/components/ui/avatar";
import { ChooseLinkDialog } from "@/features/auth/ChooseLinkTrigger";
import { cn } from "@/lib/utils";
import { useTheme } from "@/theme/ThemeProvider";
import { usePopover } from "./usePopover";

const item = "flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// Menu da conta, o mesmo na gestão e no portal (RF-ACE-10): avatar, nome, perfil e seta; abre com Minha conta,
// Trocar academia ou área (só com mais de um vínculo), Tema e Sair da conta. `bar`: sobre a barra escura do portal.
export function UserMenu({ name, roleLabel, onLogout, photoUrl, onPhotoError, switchLink, bar, noAccount }: { name: string; roleLabel?: string; onLogout?: () => void; photoUrl?: string | null; onPhotoError?: () => void; switchLink?: boolean; bar?: boolean; /** Equipe da plataforma: sem a página Minha conta (RNF-57). */ noAccount?: boolean }) {
  const { t } = useTranslation();
  const { theme, toggle } = useTheme();
  const { open, setOpen, root, button } = usePopover();
  const [choosing, setChoosing] = useState(false);
  const dark = theme === "dark";
  const ThemeIcon = dark ? Sun : Moon;
  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn("inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", bar && "hover:bg-sidebar-accent")}
      >
        <span className="sr-only">{t("layout.userMenu.label")}</span>
        <Avatar name={name} decorative photoUrl={photoUrl} onPhotoError={onPhotoError} />
        <span className={cn("hidden min-w-0 text-left leading-tight", bar ? "md:block" : "lg:block")}>
          <span className="block max-w-40 truncate font-medium">{name}</span>
          {roleLabel && <span className={cn("block text-xs", bar ? "opacity-80" : "text-muted-foreground")}>{roleLabel}</span>}
        </span>
        <ChevronDown aria-hidden="true" className="size-4" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-1 w-56 duration-200 animate-in fade-in-0 rounded-card border bg-popover p-1 text-popover-foreground shadow-menu">
          {!noAccount && (
            <Link role="menuitem" to="/conta" onClick={() => setOpen(false)} className={item}>
              <UserRound aria-hidden="true" className="size-4" />
              {t("layout.myAccount")}
            </Link>
          )}
          {switchLink && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setChoosing(true);
              }}
              className={item}
            >
              <ArrowLeftRight aria-hidden="true" className="size-4" />
              {t("chooseLink.trigger")}
            </button>
          )}
          <button type="button" role="menuitem" onClick={toggle} className={item}>
            <ThemeIcon aria-hidden="true" className="size-4" />
            {t(dark ? "theme.toLight" : "theme.toDark")}
          </button>
          {onLogout && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className={item}
            >
              <LogOut aria-hidden="true" className="size-4" />
              {t("auth.logout.label")}
            </button>
          )}
        </div>
      )}
      {choosing && (
        <ChooseLinkDialog
          onClose={() => {
            setChoosing(false);
            setTimeout(() => button.current?.focus());
          }}
        />
      )}
    </div>
  );
}
