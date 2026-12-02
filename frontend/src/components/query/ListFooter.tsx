import { CanvasPagination } from "./Pagination";

/** Rodapé da lista (RNF-51, D6): `sticky` no fim da área central, com a paginação única (os totais por coluna ficam na última linha da tabela, alinhados às colunas). */
export function ListFooter({
  page,
  pages,
  total,
  size,
  onPage,
  onSize,
}: {
  page: number;
  pages: number;
  total: number;
  size: number;
  onPage: (p: number) => void;
  onSize: (s: number) => void;
}) {
  return (
    <div className="sticky bottom-0 z-10 flex flex-col gap-1 border-t bg-background">
      <CanvasPagination page={page} pages={pages} total={total} size={size} onPage={onPage} onSize={onSize} />
    </div>
  );
}
