// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSettingsPage, type SettingsPage } from "./data";
import { WhoSeesCard } from "./WhoSeesCard";

const save = vi.hoisted(() => vi.fn(async () => ({ ok: true as const })));
vi.mock("./actions", () => ({ saveSettings: save }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
beforeEach(() => save.mockClear());
afterEach(cleanup);

type Ok = Extract<SettingsPage, { kind: "ok" }>;
const SETTINGS = {
  version: 4,
  enabled: true,
  stopped: false,
  gallery: false,
  drive_videos: false,
  review_first: false,
  guests_until: null,
};
const MISSING = { code: "PGRST202" };

/** The wedding is on 12 June 2027: uploads end on 12 July. */
function db(over: { old?: boolean; way?: string; traffic?: number } = {}) {
  const rpc: Record<string, unknown> = {
    has_permission: { data: true, error: null },
    photo_overview: {
      data: {
        usable: true,
        window: { opens_on: "2027-06-11", closes_on: "2027-07-12" },
        totals: { files: 0, trial_files: 0, deleting: 0 },
        services: [],
      },
      error: null,
    },
    photo_traffic_month: over.old
      ? { data: null, error: MISSING }
      : { data: { total: over.traffic ?? 3_100_000_000, limit: 8_000_000_000 }, error: null },
  };
  return {
    rpc: async (name: string) => rpc[name],
    from: (table: string) => {
      let columns = "";
      const answer = () => {
        if (table === "weddings") return { data: { id: "w" }, error: null };
        if (table === "photo_services") {
          return {
            data: [{ kind: "drive", state: "on", version: 1, upload_way: over.way ?? "direct" }],
            error: null,
          };
        }
        if (over.old && columns.includes("gallery")) {
          return { data: null, error: { code: "42703" } };
        }
        return { data: SETTINGS, error: null };
      };
      const query = {
        select(list: string) {
          columns = list;
          return query;
        },
        limit: () => query,
        maybeSingle: async () => answer(),
        then: (done: (value: unknown) => unknown) => Promise.resolve(answer()).then(done),
      };
      return query;
    },
  } as unknown as Parameters<typeof loadSettingsPage>[0];
}

async function page(over: Parameters<typeof db>[0] = {}): Promise<Ok> {
  const loaded = await loadSettingsPage(db(over), new Date("2027-05-01T10:00:00Z"));
  if (loaded.kind !== "ok") throw new Error(loaded.kind);
  return loaded;
}

describe("Chi le vede", () => {
  it("both switches start off, with the trial advised; each one writes only its field (AC10)", async () => {
    render(<WhoSeesCard page={await page()} />);
    const gallery = screen.getByRole("switch", { name: "Gli ospiti vedono le foto di tutti" });
    const videos = screen.getByRole("switch", { name: "Video salvati su Google Drive" });
    expect(gallery.getAttribute("aria-checked")).toBe("false");
    expect(videos.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/Fate prima una prova/)).toBeTruthy();
    const review = screen.getByRole("switch", { name: "Prima le guardiamo noi" });
    // While a choice is being saved the switches are off: a click then is lost, on purpose.
    const ready = (control: HTMLElement) =>
      waitFor(() => expect(control.hasAttribute("disabled")).toBe(false));
    await userEvent.click(gallery);
    expect(save).toHaveBeenLastCalledWith(4, { gallery: true });
    await ready(videos);
    await userEvent.click(videos);
    expect(save).toHaveBeenLastCalledWith(4, { drive_videos: true });
    await ready(review);
    await userEvent.click(review);
    expect(save).toHaveBeenLastCalledWith(4, { review_first: true });
  });

  it("the last day: 30 days is the one of the uploads, the others are written as a date (BR2)", async () => {
    render(<WhoSeesCard page={await page()} />);
    const thirty = screen.getByRole("button", { name: /30 giorni.*12 luglio 2027/ });
    expect(thirty.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(thirty);
    expect(save).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /3 mesi.*12 settembre 2027/ }));
    expect(save).toHaveBeenLastCalledWith(4, { guests_until: "2027-09-12" });
  });

  it("says the traffic of the month, also when very little", async () => {
    render(<WhoSeesCard page={await page()} />);
    expect(screen.getByTestId("traffic").textContent).toBe("3,1 di 8 GB");
    cleanup();
    render(<WhoSeesCard page={await page({ traffic: 2_000_000 })} />);
    expect(screen.getByTestId("traffic").textContent).toBe("meno di 0,1 di 8 GB");
  });

  it("with Drive through our server there is no video switch", async () => {
    render(<WhoSeesCard page={await page({ way: "relay" })} />);
    expect(screen.queryByRole("switch", { name: "Video salvati su Google Drive" })).toBeNull();
    expect(screen.getByText(/non possono guardare i video/)).toBeTruthy();
  });

  it("on a database of the first release the card is not there and the page loads", async () => {
    const old = await page({ old: true });
    expect(old.viewing).toBeNull();
    expect(old.traffic).toBeNull();
    expect(old.enabled).toBe(true);
    const { container } = render(<WhoSeesCard page={old} />);
    expect(container.textContent).toBe("");
  });
});
