/**
 * RNF-62: catálogo único dos erros da API. A mensagem e os passos de cada código ficam em `apiErrors.<CODE>` (pt-BR.json);
 * aqui só o que não é texto. Código novo sem entrada reprova o `catalog.test.ts`.
 */

/** Só aparecem por defeito (D6): levam o código de rastreio e não têm "Como resolver". */
export const UNEXPECTED = ["INTERNAL_ERROR", "MALFORMED_REQUEST", "METHOD_NOT_ALLOWED", "UNSUPPORTED_MEDIA_TYPE"];

/** Códigos que se resolvem em outra tela; o atalho só aparece para quem pode abri-la, os demais ficam com os passos. */
export const ROUTES: Record<string, { route: string; search?: string }> = {
  MODALITY_NOT_ACTIVE: { route: "academySettings", search: "?aba=modalidades" },
  FUNCTION_DISABLED: { route: "academySettings", search: "?aba=funcoes" },
  PAYMENT_ACCOUNT_NOT_CONNECTED: { route: "academySettings", search: "?aba=recebimento" },
  SUBSCRIPTION_READ_ONLY: { route: "subscription" },
  SUBSCRIPTION_SUSPENDED: { route: "subscription" },
  TWO_FACTOR_SETUP_REQUIRED: { route: "account", search: "?aba=seguranca" },
};
