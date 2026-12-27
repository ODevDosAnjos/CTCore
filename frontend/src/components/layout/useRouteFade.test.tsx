import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { Link, MemoryRouter } from "react-router";
import { useRouteFade } from "./useRouteFade";

function Shell() {
  const box = useRef<HTMLDivElement>(null);
  useRouteFade(box);
  return (
    <>
      <Link to="/b">ir b</Link>
      <div ref={box} data-testid="box" />
    </>
  );
}

function setup(reduce: boolean) {
  const animate = vi.fn();
  HTMLElement.prototype.animate = animate;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
  render(
    <MemoryRouter initialEntries={["/a"]}>
      <Shell />
    </MemoryRouter>,
  );
  return animate;
}

afterEach(() => {
  vi.unstubAllGlobals();
  // @ts-expect-error limpeza do que o teste instalou
  delete HTMLElement.prototype.animate;
});

describe("useRouteFade (CA8)", () => {
  it("anima o contêiner ao trocar o endereço, não na primeira carga", async () => {
    const animate = setup(false);
    expect(animate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("link", { name: "ir b" }));
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.contexts[0]).toBe(screen.getByTestId("box"));
  });

  it("com reduzir movimento não chama animate", async () => {
    const animate = setup(true);
    await userEvent.click(screen.getByRole("link", { name: "ir b" }));
    expect(animate).not.toHaveBeenCalled();
  });
});
