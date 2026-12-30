// Aula experimental pública (RF-AEX-01), sem sessão: "unidade-centro" recebe pedidos, "centro-antigo" é o nome curto anterior dela e
// "unidade-fechada" está com o link desligado, que é como toda academia nasce (RN-ORG-18); "unidade-centro" é uma que o ligou. Qualquer
// outro é 404. Nada fica guardado.
type Out = { status: number; body?: object };
const fail = (status: number, code: string, fields: { field: string; message: string }[] = []): Out => ({
  status,
  body: { code, message: code, changed: false, fields, traceId: "mock" },
});

const unit = {
  shortName: "unidade-centro",
  organizationName: "Academia Alfa",
  logoUrl: null,
  unitName: "Unidade Centro",
  address: "Rua Fictícia, 100, Centro, Rio de Janeiro",
  phone: "(21) 90000-0000",
  accepting: true,
  modalities: [
    { id: "00000000-0000-0000-0000-000000000103", name: "Jiu-Jitsu" },
    { id: "00000000-0000-0000-0000-000000000111", name: "Muay Thai" },
  ],
};

export function trialPage(shortName: string): Out {
  if (shortName === "unidade-centro" || shortName === "centro-antigo") return { status: 200, body: unit };
  if (shortName === "unidade-fechada") return { status: 200, body: { ...unit, shortName, accepting: false, modalities: [] } };
  return fail(404, "NOT_FOUND");
}

export function trialRequest(shortName: string, body: Record<string, unknown>): Out {
  const page = trialPage(shortName);
  if (page.status !== 200) return page;
  if (!(page.body as typeof unit).accepting) return fail(409, "CONFLICT");
  const invalid = [
    !body.contactName && "contactName",
    !/^[1-9][1-9]9\d{8}$/.test(String(body.phone ?? "")) && "phone",
    body.forChild === true && !body.childName && "childName",
    body.forChild === true && !(Number(body.childAge) >= 1 && Number(body.childAge) <= 17) && "childAge",
    body.acceptPrivacy !== true && "acceptPrivacy",
  ].filter((f): f is string => !!f);
  return invalid.length ? fail(400, "VALIDATION_ERROR", invalid.map((field) => ({ field, message: "inválido" }))) : { status: 201 };
}
