import { describe, expect, it, vi } from "vitest";
import { DRIVE_REFUSED, tryingDrive } from "./drive-try";
import type { DownloadEntry } from "./engine-transfer";

const KEY = "Bearer ya29.SECRET";
const drive = new Set(["d1", "d2"]);

const entry = (id: string): DownloadEntry => ({
  id,
  number: 1,
  name: "n.jpg",
  bytes: 1,
  url: `https://example.test/${id}`,
  ...(drive.has(id) ? { headers: { authorization: KEY } } : {}),
});

function setup(read: () => Promise<Response>, online = () => true) {
  const batch = vi.fn(async (ids: string[]) => ids.map(entry));
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(read);
  return { batch, fetch, tried: tryingDrive(batch, drive, { fetch, isOnline: online }) };
}

const refused = () => Promise.reject(new TypeError("Failed to fetch"));

describe("the try of one file of Drive (AC14, F10)", () => {
  it("tries nothing when no file of Drive is wanted", async () => {
    const { tried, fetch } = setup(refused);
    await expect(tried.batch(["b1"])).resolves.toEqual([entry("b1")]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("tries one file once, and lets all pass when the browser is allowed", async () => {
    // any status the browser may read is not a refusal
    const { tried, fetch } = setup(async () => new Response("no", { status: 401 }));
    await expect(tried.batch(["b1", "d1", "d2"])).resolves.toEqual(["b1", "d1", "d2"].map(entry));
    await tried.batch(["d2"]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe("https://example.test/d1");
    expect(fetch.mock.calls[0]![1]).toMatchObject({ headers: { authorization: KEY } });
    expect(fetch.mock.calls[0]![1].signal!.aborted).toBe(true);
  });

  it("sends all Drive's files to the list and asks their key no more", async () => {
    const { tried, fetch, batch } = setup(refused);
    await expect(tried.batch(["b1", "d1"])).resolves.toEqual([
      entry("b1"),
      { id: "d1", reason: DRIVE_REFUSED },
    ]);
    expect(fetch).toHaveBeenCalledTimes(2);
    await expect(tried.batch(["d2", "b2"])).resolves.toEqual([
      entry("b2"),
      { id: "d2", reason: DRIVE_REFUSED },
    ]);
    await tried.batch(["d1"]);
    expect(batch.mock.calls.map(([ids]) => ids)).toEqual([["b1", "d1"], ["b2"]]);
    // a retry asks the browser again
    tried.again();
    await tried.batch(["d1"]);
    expect(batch).toHaveBeenCalledTimes(3);
  });

  it("says offline, not refused, when the network is gone", async () => {
    let online = false;
    const { tried } = setup(refused, () => online);
    await expect(tried.batch(["d1"])).rejects.toThrow("offline");
    online = true;
    // nothing was decided
    await expect(tried.batch(["d1"])).resolves.toEqual([{ id: "d1", reason: DRIVE_REFUSED }]);
  });

  it("decides nothing while the server does not answer", async () => {
    const batch = vi.fn(async () => null);
    const tried = tryingDrive(batch, drive, { fetch: refused, isOnline: () => true });
    await expect(tried.batch(["d1"])).resolves.toBeNull();
  });
});
