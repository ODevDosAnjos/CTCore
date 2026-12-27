import textos from "./textos.pt-BR.json";

// RN-SIT-04: todo texto do site vem de textos.pt-BR.json; aqui só se lê por caminho ("precos.h1").
export function valor<T = unknown>(caminho: string): T {
  return caminho.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], textos) as T;
}

export const t = (caminho: string) => valor<string>(caminho);
