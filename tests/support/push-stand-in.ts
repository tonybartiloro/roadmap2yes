/**
 * A local stand-in for a push service (FEAT-2026-039). The tests put `open` in place of `lib/push/transport`, so
 * the app "calls Google" and reaches this server on 127.0.0.1 instead. It can also decrypt what it received.
 */
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";
import { createServer, request, type IncomingHttpHeaders, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

export interface Received {
  path: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

export async function startStandIn() {
  const received: Received[] = [];
  /** By the last piece of the address; `0` = never answers. Default 201. */
  const answers = new Map<string, number>();
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      received.push({ path: req.url!, headers: req.headers, body: Buffer.concat(chunks) });
      const status = answers.get(req.url!.split("/").pop()!) ?? 201;
      if (status === 0) return;
      res.writeHead(status, status === 307 ? { Location: "http://127.0.0.1:9/elsewhere" } : {});
      res.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  let port = (server.address() as AddressInfo).port;
  const open = (
    url: string,
    options: { method: "POST"; headers: Record<string, string> },
    onResponse: (response: IncomingMessage) => void,
  ) =>
    request(
      { host: "127.0.0.1", port, path: new URL(url).pathname, agent: false, ...options },
      onResponse,
    );
  return {
    received,
    answers,
    open,
    /** A port nobody listens on: "never opened". */
    down() {
      port = 9;
    },
    up() {
      port = (server.address() as AddressInfo).port;
    },
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}

/** The keys of one pretend browser, and the way back from a message to its text. */
export function pretendBrowser(name = randomBytes(8).toString("hex")) {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const p256dh = ecdh.getPublicKey();
  const auth = randomBytes(16);
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    name,
    p256dh,
    auth,
    read(body: Buffer): string {
      const salt = body.subarray(0, 16);
      const sender = body.subarray(21, 86);
      const info = Buffer.concat([Buffer.from("WebPush: info\0"), p256dh, sender]);
      const ikm = Buffer.from(hkdfSync("sha256", ecdh.computeSecret(sender), auth, info, 32));
      const key = hkdfSync("sha256", ikm, salt, "Content-Encoding: aes128gcm\0", 16);
      const nonce = hkdfSync("sha256", ikm, salt, "Content-Encoding: nonce\0", 12);
      const decipher = createDecipheriv("aes-128-gcm", Buffer.from(key), Buffer.from(nonce));
      decipher.setAuthTag(body.subarray(body.length - 16));
      const text = Buffer.concat([
        decipher.update(body.subarray(86, body.length - 16)),
        decipher.final(),
      ]);
      return text.subarray(0, text.length - 1).toString("utf8");
    },
  };
}
