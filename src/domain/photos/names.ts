/** Names of guests and of files (FEAT-2026-035: AC3, AC14, BR5). */
export const NAME_MIN = 2;
export const NAME_MAX = 40;

/** Trimmed, single spaces; null when it is not 2-40 characters. */
export function cleanName(raw: string): string | null {
  const name = raw.replace(/\s+/g, " ").trim();
  const length = [...name].length;
  return length >= NAME_MIN && length <= NAME_MAX ? name : null;
}

/**
 * BR5: two people called "Anna" stay two, "Anna" and "Anna (2)". Give the people in the order they arrived;
 * the answer has the name to show for each id.
 */
export function numberedNames(
  people: readonly { id: string; name: string }[],
): Map<string, string> {
  const seen = new Map<string, number>();
  return new Map(
    people.map(({ id, name }) => {
      const key = name.trim().toLocaleLowerCase("it");
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      return [id, n === 1 ? name : `${name} (${n})`];
    }),
  );
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/3gpp": "3gp",
  "video/webm": "webm",
};

/** `2027-06-12_18-40_Anna_0012.jpg`, Rome time: the same for the service, the download and the zip. */
export function fileName({
  at,
  name,
  n,
  mime,
}: {
  at: Date;
  name: string | null;
  n: number;
  mime: string;
}): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Rome",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((part) => [part.type, part.value]),
  );
  // 50 characters: also in letters of 4 bytes the whole name stays under the 255 bytes of a disk (SEC3-3).
  const who =
    [
      ...(name ?? "")
        .normalize("NFC")
        .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
        .replace(/^-+/, ""),
    ]
      .slice(0, 50)
      .join("")
      .replace(/-+$/, "") || "Ospite";
  const when = `${parts["year"]}-${parts["month"]}-${parts["day"]}_${parts["hour"]}-${parts["minute"]}`;
  return `${when}_${who}_${String(n).padStart(4, "0")}.${EXTENSIONS[mime] ?? "bin"}`;
}
