import { Link } from "react-router";
import { OrgMark } from "./OrgMark";

// RF-ORG-05: a barra do portal mostra a academia (nome e imagem, ou as iniciais), como link para o Início; não há o que escolher.
export function PortalBrand({ name, imageUrl, home }: { name: string; imageUrl?: string | null; home: string }) {
  return (
    <Link to={home} className="flex min-h-11 min-w-0 items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <OrgMark name={name} logoUrl={imageUrl} />
      <span className="truncate font-heading text-lg font-semibold uppercase tracking-wide">{name}</span>
    </Link>
  );
}
