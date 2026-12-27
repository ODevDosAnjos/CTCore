import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { useActiveNotices } from "./useActiveNotices";

// RF-PNL-08: faixas dos avisos da plataforma no topo da gestão, até três (o servidor já ordena e corta). Sem botão de fechar: some quando o aviso termina.
// Carregando, com erro ou sem aviso não mostra nada: o aviso é ajuda, não barreira.
export function PlatformNoticeBanner() {
  const { t } = useTranslation();
  const { data } = useActiveNotices();
  if (!data || data.length === 0) return null;
  return (
    <div role="region" aria-label={t("layout.platformNotice.label")} className="flex flex-col gap-2 px-4 pt-4">
      {data.map((n) => (
        <Banner key={n.id} tone={n.important ? "warn" : "info"}>
          <strong>{n.title}.</strong> {n.text}
        </Banner>
      ))}
    </div>
  );
}
