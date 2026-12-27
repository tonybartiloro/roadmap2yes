// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, deferredView, SLOW_MS, useLatch } from "./deferred";

const toast = vi.hoisted(() => ({ loading: vi.fn(), error: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const Hello = ({ name }: { name: string }) => <p>Ciao {name}</p>;
/** A download the test ends by hand. */
function download() {
  const calls: { arrive: () => void; fail: () => void }[] = [];
  const load = vi.fn(
    () =>
      new Promise<typeof Hello>((resolve, reject) => {
        calls.push({ arrive: () => resolve(Hello), fail: () => reject(new Error("offline")) });
      }),
  );
  return { load, calls };
}
const flush = () => act(async () => undefined);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("deferred", () => {
  it("downloaded ahead, it is there at the first render", async () => {
    const { load, calls } = download();
    const Part = deferred(load);
    Part.preload();
    calls[0]!.arrive();
    await flush();
    render(<Part name="Jolanda" />);
    expect(screen.getByText("Ciao Jolanda")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("draws nothing while it comes, says so only when slow, then appears", async () => {
    const { load, calls } = download();
    const Part = deferred(load);
    const { container } = render(<Part name="Tito" />);
    expect(container.textContent).toBe("");
    expect(toast.loading).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(SLOW_MS));
    expect(toast.loading).toHaveBeenCalledTimes(1);
    calls[0]!.arrive();
    await flush();
    expect(screen.getByText("Ciao Tito")).toBeTruthy();
    expect(toast.dismiss).toHaveBeenCalled();
  });

  it("a failed download offers a retry, and after a second failure a reload", async () => {
    const { load, calls } = download();
    const Part = deferred(load);
    render(<Part name="Tito" />);
    calls[0]!.fail();
    await flush();
    const first = toast.error.mock.calls[0]![1] as {
      action: { label: string; onClick: () => void };
    };
    expect(first.action.label).toBe("Riprova");
    act(() => first.action.onClick());
    calls[1]!.fail();
    await flush();
    const second = toast.error.mock.calls[1]![1] as { action: { label: string } };
    expect(second.action.label).toBe("Ricarica");
  });

  it("a redraw of the screen does not try again, a new request of the person does", async () => {
    const { load, calls } = download();
    const Part = deferred(load, (props: { name: string; other?: number }) => props.name);
    const view = render(<Part name="Tito" other={1} />);
    calls[0]!.fail();
    await flush();
    view.rerender(<Part name="Tito" other={2} />);
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    view.rerender(<Part name="Jolanda" />);
    calls[1]!.arrive();
    await flush();
    expect(screen.getByText("Ciao Jolanda")).toBeTruthy();
  });

  it("takes its notice away with it", async () => {
    const { load, calls } = download();
    const Part = deferred(load);
    const view = render(<Part name="Tito" />);
    calls[0]!.fail();
    await flush();
    toast.dismiss.mockClear();
    view.unmount();
    expect(toast.dismiss).toHaveBeenCalledWith("deferred-failed");
  });
});

describe("deferredView", () => {
  it("a view whose code does not arrive says why and offers to reload", async () => {
    const { load, calls } = download();
    const Part = deferredView(load);
    await act(async () => void render(<Part name="Tito" />));
    calls[0]!.fail();
    await flush();
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("alert").textContent).toContain("Non riesco ad aprire");
    expect(screen.getByRole("button", { name: "Ricarica" })).toBeTruthy();
  });
});

describe("deferredView after a download ahead that failed", () => {
  it("asks for the code again at the opening, and shows the view", async () => {
    const { load, calls } = download();
    const Part = deferredView(load);
    Part.preload();
    calls[0]!.fail();
    await flush();
    await act(async () => void render(<Part name="Tito" />));
    expect(calls).toHaveLength(2);
    calls[1]!.arrive();
    await flush();
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(screen.getByText("Ciao Tito")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("an opening that failed is asked again by the next one", async () => {
    const { load, calls } = download();
    const Part = deferredView(load);
    let view!: ReturnType<typeof render>;
    await act(async () => void (view = render(<Part name="Tito" />)));
    calls[0]!.fail();
    await flush();
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole("alert")).toBeTruthy();
    view.unmount();
    await act(async () => void render(<Part name="Jolanda" />));
    calls[1]!.arrive();
    await flush();
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(screen.getByText("Ciao Jolanda")).toBeTruthy();
  });
});

describe("useLatch", () => {
  it("stays true once it was", () => {
    const Probe = ({ wanted }: { wanted: boolean }) => <p>{String(useLatch(wanted))}</p>;
    const view = render(<Probe wanted={false} />);
    expect(view.container.textContent).toBe("false");
    view.rerender(<Probe wanted />);
    view.rerender(<Probe wanted={false} />);
    expect(view.container.textContent).toBe("true");
  });
});
