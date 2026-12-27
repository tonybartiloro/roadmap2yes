import "server-only";
import { openSecret, sealSecret } from "@/lib/email/secret-box";
import { newKeyPair, type VapidKeys } from "@/lib/push/encrypt";
import { storedKeys, type StoredKeys } from "./push-store";

/**
 * The keys of a wedding (ADR-0022): made by the app at the first use, the private one kept encrypted (it needs
 * the database AND `RSVP_LINK_SECRET`). If that secret changed, a new pair takes the place of the old one.
 */
export function openKeys(weddingId: string, stored: StoredKeys): VapidKeys | null {
  try {
    const text = openSecret(stored.secretBox, { weddingId, service: "push" });
    return { publicKey: stored.publicKey, privateKey: Buffer.from(text, "base64url") };
  } catch {
    console.error("[push] key_unreadable");
    return null;
  }
}

/** `null` = the alerts cannot be used now (database, migration or secret missing). */
export async function weddingKeys(weddingId: string): Promise<VapidKeys | null> {
  const stored = await storedKeys(weddingId);
  if (stored === undefined) return null;
  const open = stored && openKeys(weddingId, stored);
  if (open) return open;
  try {
    const pair = newKeyPair();
    const saved = await storedKeys(weddingId, {
      publicKey: pair.publicKey,
      secretBox: sealSecret(pair.privateKey.toString("base64url"), { weddingId, service: "push" }),
      ...(stored ? { replaces: stored.publicKey } : {}),
    });
    // somebody else may have saved first: theirs counts
    return saved ? openKeys(weddingId, saved) : null;
  } catch {
    console.error("[push] key_missing");
    return null;
  }
}
