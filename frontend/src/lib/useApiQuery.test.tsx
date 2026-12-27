import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { useApiQuery } from "./useApiQuery";

function Probe({ path }: { path: string }) {
  return <output>{useApiQuery(path).status}</output>;
}
const refuse = (field: string, code = "VALIDATION_ERROR") => HttpResponse.json({ code, message: "x", changed: false, fields: [{ field, message: "valor inválido" }] }, { status: 400 });
const open = (path: string, answer: () => Response) => {
  server.use(http.get(`/api/v1${path.split("?")[0]}`, answer));
  render(
    <MemoryRouter>
      <SessionProvider>
        <Probe path={path} />
      </SessionProvider>
    </MemoryRouter>,
  );
};

describe("useApiQuery: identificador malformado (issue 1200, CA6)", () => {
  it("400 no identificador do caminho vira não encontrado", async () => {
    open("/students/abc", () => refuse("id"));
    expect(await screen.findByText("notFound")).toBeInTheDocument();
  });

  it.each([
    ["filtro inválido", "/students?status=XX", "status"],
    ["outro campo no caminho com id", "/students/abc?page=0", "page"],
    ["id enviado como filtro", "/students?id=abc", "id"],
  ])("400 de %s continua como erro", async (_, path, field) => {
    open(path, () => refuse(field));
    expect(await screen.findByText("error")).toBeInTheDocument();
  });

  it("400 de regra, com outro código, continua como erro", async () => {
    open("/students/abc", () => refuse("id", "UNPROCESSABLE"));
    expect(await screen.findByText("error")).toBeInTheDocument();
  });

  it("403 continua sem permissão", async () => {
    open("/students/abc", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    expect(await screen.findByText("forbidden")).toBeInTheDocument();
  });
});
