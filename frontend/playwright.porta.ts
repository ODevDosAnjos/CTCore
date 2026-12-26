// #932: porta do e2e por worktree. CI: 5173; senão E2E_PORT; senão 5200-5299 derivada da pasta.
export function portaDoE2e(env: Record<string, string | undefined>, pasta: string): number {
  if (env.CI) return 5173;
  const escolhida = Number(env.E2E_PORT);
  if (Number.isInteger(escolhida) && escolhida > 0 && escolhida < 65536) return escolhida;
  const norm = pasta.replace(/\\/g, "/").toLowerCase();
  let soma = 0;
  for (const c of norm) soma += c.codePointAt(0) ?? 0;
  return 5200 + (soma % 100);
}
