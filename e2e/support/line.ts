/**
 * A phone line between the browser and the app under test, so that a test can really cut it. The browser's offline
 * switch does not reach the requests of a service worker; a server that drops the connection does.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";

export type Line = {
  url: string;
  /** No network: every connection is dropped. */
  cut(): void;
  /** A very weak network: requests are taken and never answered. */
  stall(): void;
  restore(): void;
  /** A slow network: every request is answered, but only after `ms`. */
  slow(ms: number): void;
  /** Answers `path` with this script instead of the app's (a new version of the service worker). */
  swap(path: string, script: string): void;
  close(): Promise<void>;
};

export async function openLine(upstream: string): Promise<Line> {
  const target = new URL(upstream);
  let state: "up" | "cut" | "stall" = "up";
  let delay = 0;
  const swapped = new Map<string, string>();
  const server = http.createServer((request, response) => {
    if (state === "cut") return void request.socket.destroy();
    if (state === "stall") return;
    const script = swapped.get(request.url ?? "");
    if (script !== undefined) {
      response.writeHead(200, {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "no-cache",
      });
      return void response.end(script);
    }
    const send = () => {
      const forward = http.request(
        {
          host: target.hostname,
          port: target.port,
          method: request.method,
          path: request.url,
          headers: request.headers,
        },
        (answer) => {
          response.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(response);
        },
      );
      forward.on("error", () => request.socket.destroy());
      request.pipe(forward);
    };
    if (delay) setTimeout(send, delay);
    else send();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    cut() {
      state = "cut";
      server.closeAllConnections();
    },
    stall() {
      state = "stall";
      server.closeAllConnections();
    },
    restore() {
      state = "up";
      delay = 0;
      server.closeAllConnections();
    },
    slow(ms) {
      delay = ms;
      server.closeAllConnections();
    },
    swap: (path, script) => void swapped.set(path, script),
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}
