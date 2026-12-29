export interface Excecao {
  arquivo: string; // relativo a src/
  componente: string;
  classes: string[];
  motivo: string;
  issue: string; // issue que remove a exceção
}

// Vazia desde a issue 817, que converteu os usos em variantes. A lista só pode diminuir: uso novo reprova e vira variante do componente ou layout no pai.
export const EXCECOES: Excecao[] = [];
