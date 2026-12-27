import { mockPermissions } from "@/mocks/permissions";
import { buildTabs } from "./buildTabs";

const t = (k: string) => k.split(".").pop()!;
const ids = (role: string, p = mockPermissions(role)) => buildTabs(p, t).map((x) => x.id);

describe("buildTabs", () => {
  it("CA9: gestão tem 4 abas (a aba Menu é da moldura); o Professor usa as abas do portal (#789)", () => {
    expect(ids("COORDINATOR")).toEqual(["home", "students", "agenda", "collections"]);
  });

  it("CA11: sem permissão a aba não aparece; Cobranças leva à rota", () => {
    const p = { ...mockPermissions("COORDINATOR"), STUDENT_MANAGE: "NONE" as const };
    expect(ids("COORDINATOR", p)).not.toContain("students");
    expect(buildTabs(mockPermissions("COORDINATOR"), t).find((x) => x.id === "collections")?.href).toBeTruthy();
  });
});
