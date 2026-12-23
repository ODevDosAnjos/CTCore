/** Caixa de seleção do cartão do celular (a tabela tem a dela na `DataTable`). */
export function RowSelect({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: () => void }) {
  return (
    <span className="flex min-h-11 items-center">
      <input type="checkbox" className="size-6" aria-label={label} checked={checked} onChange={onToggle} />
    </span>
  );
}
