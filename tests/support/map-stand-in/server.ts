/**
 * Stand-in for the address search and the map tiles (FEAT-2026-039): the servers of the browser tests are pointed
 * here (`MAP_GEOCODER_URL`, `MAP_TILES_URL`), so no test ever calls OpenStreetMap. It knows one invented villa in
 * Fiesole and the four tiles of `tests/fixtures/map`; every other tile is empty.
 */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";

const FIXTURES = path.join(process.cwd(), "tests", "fixtures", "map");

const PLACES = [
  { display_name: "Villa dei Cipressi, Via delle Querce, Fiesole", lat: "43.8069", lon: "11.2932" },
  { display_name: "Via delle Querce, Fiesole, Firenze", lat: "43.8074", lon: "11.2941" },
];

export async function startMapStandIn({ port }: { port: number }) {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://stand-in");
    const send = (status: number, type: string, body?: string | Uint8Array) => {
      response.writeHead(status, { "content-type": type });
      response.end(body);
    };
    if (url.pathname === "/__health") return send(200, "text/plain", "ok");
    if (url.pathname === "/search") {
      // "nessun ..." finds nothing
      const found = /nessun/i.test(url.searchParams.get("q") ?? "") ? [] : PLACES;
      return send(200, "application/json", JSON.stringify(found));
    }
    const tile = /^\/tiles\/(\d+)\/(\d+)\/(\d+)\.mvt$/.exec(url.pathname);
    if (!tile) return send(404, "text/plain");
    readFile(path.join(FIXTURES, `fiesole_${tile[1]}_${tile[2]}_${tile[3]}.mvt`)).then(
      (bytes) => send(200, "application/x-protobuf", bytes),
      () => send(204, "application/x-protobuf"),
    );
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((done) => void server.close(() => done())),
  };
}
