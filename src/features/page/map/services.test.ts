// Against a stand-in server on this machine: the real services are never called by a test.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readMapConfig } from "@/lib/app-config";
import { fakeTile } from "../../../../tests/fixtures/map/encode";
import { drawMap, searchPlace, type MapServiceOptions } from "./services";

const FIESOLE = { lat: 43.8069, lon: 11.2932 };

type Reply = (request: IncomingMessage, response: ServerResponse) => void;
let reply: Reply;
const asked: { url: string; userAgent: string | undefined }[] = [];
const server = createServer((request, response) => {
  asked.push({ url: request.url ?? "", userAgent: request.headers["user-agent"] });
  reply(request, response);
});
let base = "";

beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  asked.length = 0;
});

const take = vi.fn(async () => ({ ok: true as const, wait_ms: 0 }));
const options = (extra: Partial<MapServiceOptions> = {}): MapServiceOptions => ({
  take,
  env: {
    MAP_GEOCODER_URL: `${base}/search`,
    MAP_TILES_URL: `${base}/tiles/{z}/{x}/{y}.mvt`,
    NEXT_PUBLIC_SITE_URL: "https://app.example.test",
  },
  ...extra,
});

const json =
  (body: unknown, status = 200): Reply =>
  (_, response) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
const tiles: Reply = (request, response) => {
  const [, x, y] = /\/14\/(\d+)\/(\d+)\.mvt$/.exec(request.url ?? "")!;
  response.end(
    readFileSync(
      new URL(`../../../../tests/fixtures/map/fiesole_14_${x}_${y}.mvt`, import.meta.url),
    ),
  );
};

describe("configuration", () => {
  it("uses OpenStreetMap by default, and `off` switches a service off", () => {
    expect(readMapConfig({})).toEqual({
      geocoderUrl: "https://nominatim.openstreetmap.org/search",
      tilesUrl: "https://vector.openstreetmap.org/shortbread_v1/{z}/{x}/{y}.mvt",
      userAgent: "roadmap2yes/1.0 (+http://localhost:3000)",
    });
    expect(
      readMapConfig({ MAP_GEOCODER_URL: "off", MAP_TILES_URL: "off", NODE_ENV: "production" }),
    ).toEqual({ geocoderUrl: null, tilesUrl: null, userAgent: "roadmap2yes/1.0" });
  });

  it("never reaches the real services by default under tests", () => {
    for (const env of [process.env, { CI: "true" }, { E2E_CLOCK: "1" }]) {
      expect(readMapConfig(env)).toMatchObject({ geocoderUrl: null, tilesUrl: null });
    }
    const vercel = { VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "app.example.test" };
    expect(readMapConfig({ ...vercel, CI: "1" }).geocoderUrl).not.toBeNull();
  });

  it("does not call anything, nor count, when a service is off", async () => {
    take.mockClear();
    const off = { take, env: { MAP_GEOCODER_URL: "off", MAP_TILES_URL: "off" } };
    await expect(searchPlace("Fiesole", off)).resolves.toEqual({ status: "off" });
    await expect(drawMap(FIESOLE, off)).resolves.toBeNull();
    expect(take).not.toHaveBeenCalled();
  });
});

describe("searchPlace", () => {
  it("sends the text alone and gives at most five places", async () => {
    const place = { display_name: "Fiesole, Toscana, Italia", lat: "43.8069", lon: "11.2932" };
    reply = json([{ display_name: 5 }, ...Array.from({ length: 8 }, () => place)]);
    const found = await searchPlace("  Piazza Mino,\n Fiesole ", options());
    expect(found).toEqual({
      status: "ok",
      places: Array.from({ length: 5 }, () => ({
        label: "Fiesole, Toscana, Italia",
        lat: 43.8069,
        lon: 11.2932,
      })),
    });
    const url = new URL(asked[0]!.url, base);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "Piazza Mino, Fiesole",
      format: "jsonv2",
      limit: "5",
      "accept-language": "it",
    });
    expect(asked[0]!.userAgent).toBe("roadmap2yes/1.0 (+https://app.example.test)");
  });

  it("respects the limit, without calling", async () => {
    const full = options({ take: async () => ({ ok: false }) });
    await expect(searchPlace("Fiesole", full)).resolves.toEqual({ status: "limit" });
    expect(asked).toHaveLength(0);
  });

  it("waits as long as the limit asks", async () => {
    reply = json([]);
    const before = Date.now();
    await searchPlace("Fiesole", options({ take: async () => ({ ok: true, wait_ms: 120 }) }));
    expect(Date.now() - before).toBeGreaterThanOrEqual(110);
  });

  it.each([
    ["429", json([], 429), "limit"],
    ["500", json([], 500), "down"],
    ["not a list", json({ error: "no" }), "down"],
    ["an enormous answer", json("x".repeat(2_000_000)), "down"],
    [
      "a redirect",
      ((_, response) => {
        response.writeHead(302, { location: "/elsewhere" });
        response.end();
      }) as Reply,
      "down",
    ],
  ])("answers %s without throwing", async (_, how, status) => {
    reply = how;
    await expect(searchPlace("Fiesole", options())).resolves.toEqual({ status });
    expect(asked).toHaveLength(1);
  });

  it("gives up on a slow service", async () => {
    reply = () => {};
    await expect(searchPlace("Fiesole", options({ requestMs: 100 }))).resolves.toEqual({
      status: "down",
    });
  });

  it("is down, not broken, when the limit cannot be read", async () => {
    const broken = options({ take: async () => Promise.reject(new Error("database")) });
    await expect(searchPlace("Fiesole", broken)).resolves.toEqual({ status: "down" });
  });
});

describe("drawMap", () => {
  it("draws from the four tiles around the point", async () => {
    reply = tiles;
    const drawing = await drawMap(FIESOLE, options());
    expect(drawing?.center).toEqual(FIESOLE);
    expect(asked.map((one) => one.url).sort()).toEqual([
      "/tiles/14/8705/5969.mvt",
      "/tiles/14/8705/5970.mvt",
      "/tiles/14/8706/5969.mvt",
      "/tiles/14/8706/5970.mvt",
    ]);
  });

  it("looks wider where the near frame says nothing, and keeps it if the wider one fails", async () => {
    const track = { type: 2 as const, tags: { kind: "track" }, parts: [[0, 3000, 4095, 3000]] };
    let wideFails = false;
    reply = (request, response) => {
      if (wideFails && request.url!.includes("/13/")) response.writeHead(500);
      response.end(
        wideFails && request.url!.includes("/13/") ? "" : fakeTile({ streets: [track] }),
      );
    };
    take.mockClear();
    expect((await drawMap(FIESOLE, options()))?.metres).toBe(3200);
    expect(take).toHaveBeenCalledTimes(1);
    expect(asked.filter((one) => one.url.includes("/13/")).length).toBeGreaterThan(0);
    wideFails = true;
    expect((await drawMap(FIESOLE, options()))?.metres).toBe(1600);
  });

  it.each([
    ["an error", json([], 500)],
    ["an enormous tile", json("x".repeat(2_000_000))],
    ["not a tile", json([])],
  ])("is null on %s", async (_, how) => {
    reply = how;
    await expect(drawMap(FIESOLE, options())).resolves.toBeNull();
  });

  it("is null when slow, over the limit, or the point is impossible", async () => {
    reply = () => {};
    await expect(drawMap(FIESOLE, options({ totalMs: 100 }))).resolves.toBeNull();
    asked.length = 0;
    const full = options({ take: async () => ({ ok: false }) });
    await expect(drawMap(FIESOLE, full)).resolves.toBeNull();
    await expect(drawMap({ lat: 99, lon: 0 }, options())).resolves.toBeNull();
    expect(asked).toHaveLength(0);
  });
});
