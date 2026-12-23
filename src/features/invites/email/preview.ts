import type { EmailBlocked } from "./answer";

/**
 * The exact email on screen (AC13): the HTML is the one the server composes for the guest, the GIF is the one the
 * browser has just made. The file does not travel for this, and nothing is sent, reserved or kept.
 */

export type EmailPreview = Readonly<{
  /** The address of now, as in the guest list; null = none. */
  to: string | null;
  /** Goes back with the send: what leaves is this, or nothing does. */
  seen: string;
  /** The sender the guest sees. */
  fromName: string;
  /** With "Aggiornato: " when it would leave so. */
  subject: string;
  /** Still with `cid:invito`: goes through `previewDocument`. */
  html: string;
}>;
export type PreviewReply = Readonly<{ ok: true; data: EmailPreview }> | Readonly<{ ok: false; answer: EmailBlocked }>;

/** The `sandbox` of the frame: no scripts, no origin, no pop-ups, no way out. */
export const PREVIEW_SANDBOX = "";
const IMAGE = 'src="cid:invito"';

/**
 * What goes in `srcDoc` of `<iframe sandbox={PREVIEW_SANDBOX}>`. The only two changes: the image as `data:`, and a
 * target the sandbox refuses, so that a tap on the button opens nothing (it is the guest's own link).
 */
export async function previewDocument(html: string, gif: Blob): Promise<string> {
  const bytes = new Uint8Array(await gif.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const image = `src="data:image/gif;base64,${btoa(binary)}"`;
  return html.replace("<head>", () => '<head><base target="_blank">').replace(IMAGE, () => image);
}
