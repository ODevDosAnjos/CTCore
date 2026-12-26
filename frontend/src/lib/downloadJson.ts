import { api } from "@/lib/api";

/** RF-LGP-01: lê o JSON da API com a sessão e o salva por um link criado no código. Lança ApiError como `api`, sem salvar nada. */
export async function downloadJson(path: string, fileName: string): Promise<void> {
  const data = await api<unknown>(path);
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
