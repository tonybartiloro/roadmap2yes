/** The browser's side of step 5: the same `XMLHttpRequest` PUT the guests' page uses. */
const PART_TIMEOUT_MS = 120_000;

export function putPart(
  url: string,
  headers: Record<string, string>,
  body: Uint8Array<ArrayBuffer>,
): Promise<{ status: number; text: string }> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    const end = () =>
      resolve({ status: request.status, text: request.status ? request.responseText : "" });
    request.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.timeout = PART_TIMEOUT_MS;
    request.onload = end;
    request.onerror = end;
    request.ontimeout = end;
    request.send(new Blob([body]));
  });
}

/** Random bytes: nothing of anybody is in the check file. */
export function testBytes(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length);
  for (let at = 0; at < length; at += 65536) {
    crypto.getRandomValues(bytes.subarray(at, Math.min(at + 65536, length)));
  }
  return bytes;
}

export async function sha256Hex(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
