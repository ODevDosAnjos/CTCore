/** Forma simples do texto do comunicado (RN-COM-05), a mesma do servidor: sem `**`, e o link vira "texto (endereço)". */
export const plainAnnouncement = (body: string) => body.replace(/\[([^\]]*)\]\(([^)\s]*)\)/g, (_, text: string, url: string) => `${text} (${url})`).replaceAll("**", "");
