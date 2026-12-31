import { render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { api } from "@/lib/api";
import { mockPermissions, NO_KEYS } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { PermissionsFrame } from "@/test/PermissionsFrame";
import { usePermissions } from "./usePermissions";

// RN-ACE-32 (issue 1287): o que o Dono libera ou tira chega à tela aberta sem recarregar: ao voltar à janela e depois de uma ação recusada.
let released: boolean;
let reads: number;

function Probe() {
  return <p>Estorno: {usePermissions().permissions?.REFUND ?? "…"}</p>;
}

async function setup() {
  released = true;
  reads = 0;
  server.use(
    http.get("/api/v1/permissions", () => {
      reads++;
      return HttpResponse.json({ permissions: released ? mockPermissions("ADMINISTRATOR") : mockPermissions("ADMINISTRATOR", NO_KEYS) });
    }),
    http.all("/api/v1/probe", () => HttpResponse.json({ code: "FORBIDDEN", fields: [] }, { status: 403 })),
  );
  render(
    <PermissionsFrame>
      <Probe />
    </PermissionsFrame>,
  );
  await screen.findByText("Estorno: FULL");
  released = false;
}

describe("releitura das permissões", () => {
  it("relê quando a pessoa volta à janela", async () => {
    await setup();
    window.dispatchEvent(new Event("focus"));
    expect(await screen.findByText("Estorno: NONE")).toBeInTheDocument();
  });

  it("RN-ORG-18 (#1274): leitura recusada porque a função foi desligada também relê", async () => {
    await setup();
    server.use(http.get("/api/v1/probe", () => HttpResponse.json({ code: "FUNCTION_DISABLED", fields: [] }, { status: 403 })));
    await expect(api("/probe")).rejects.toMatchObject({ status: 403 });
    expect(await screen.findByText("Estorno: NONE")).toBeInTheDocument();
  });

  it("relê quando uma escrita é recusada com 403; uma leitura recusada não relê", async () => {
    await setup();
    await expect(api("/probe")).rejects.toMatchObject({ status: 403 });
    expect(reads).toBe(1);
    await expect(api("/probe", { method: "POST", body: {} })).rejects.toMatchObject({ status: 403 });
    expect(await screen.findByText("Estorno: NONE")).toBeInTheDocument();
    await waitFor(() => expect(reads).toBe(2));
  });
});
