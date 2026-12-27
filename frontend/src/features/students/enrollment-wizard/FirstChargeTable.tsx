import { useTranslation } from "react-i18next";
import { formatMoney } from "@/components/fields/masks";
import { Badge } from "@/components/ui/badge";

export interface ChargeRow {
  key: string;
  label: string;
  /** Selo ao lado do nome (ex.: "Isenta"). */
  badge?: string;
  due: string;
  /** Valor cheio riscado, quando a linha está isenta. */
  struck?: number;
  cents: number;
}

// Tabela da primeira cobrança, no Resumo (sem valores por meio de pagamento, item 659).
export function FirstChargeTable({ rows, total }: { rows: ChargeRow[]; total?: number }) {
  const { t } = useTranslation();
  const k = "enrollmentWizard.table.";
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b text-xs uppercase text-muted-foreground">
            <th scope="col" className="py-2 pr-3 font-semibold">{t(`${k}charge`)}</th>
            <th scope="col" className="py-2 pr-3 font-semibold">{t(`${k}due`)}</th>
            <th scope="col" className="py-2 pr-3 text-right font-semibold">{t(`${k}value`)}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b align-top">
              <th scope="row" className="py-2 pr-3 font-medium">
                {r.label} {r.badge && <Badge tone="neutral">{r.badge}</Badge>}
              </th>
              <td className="py-2 pr-3">{r.due}</td>
              <td className="whitespace-nowrap py-2 pr-3 text-right">
                {r.struck !== undefined && <del className="mr-2 text-muted-foreground">{formatMoney(r.struck)}</del>}
                {formatMoney(r.cents)}
              </td>
            </tr>
          ))}
        </tbody>
        {total !== undefined && (
          <tfoot>
            <tr className="font-semibold">
              <th scope="row" className="py-2 pr-3">{t(`${k}total`)}</th>
              <td />
              <td className="whitespace-nowrap py-2 pr-3 text-right">{formatMoney(total)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
