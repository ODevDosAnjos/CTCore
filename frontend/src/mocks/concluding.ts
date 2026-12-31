// RN-MAT-26: os testes concluem a matrícula como a tela, confirmando a quantidade e o total que a prévia anunciou.
type Send = (method: string, path: string, body?: unknown) => Promise<Response>;

export async function concluding(send: Send, path: string, body: object) {
  const preview = await send("POST", path.replace(/conclude$/, "preview"), body);
  const forecast = preview.ok ? ((await preview.json()) as { forecast: { count: number; totalCents: number } }).forecast : { count: 0, totalCents: 0 };
  return send("POST", path, { ...body, confirmedCharges: { count: forecast.count, totalCents: forecast.totalCents } });
}
