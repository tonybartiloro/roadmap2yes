/** The "Scarica tutto" page (AC14): what there is to download, by space. No address and no key is made here. */
import "server-only";
import type { DownloadFile } from "@/domain/photos";
import type { createClient } from "@/lib/supabase/server";
import { readFiles } from "./files";

type Db = Awaited<ReturnType<typeof createClient>>;

export type Space = "drive" | "b2" | "r2";

export type PageFile = DownloadFile & { space: Space };

export type DownloadPage = {
  files: PageFile[];
  /** Of `files`, those the guests do not see. */
  hidden: number;
  /** Files of a disconnected space: not downloaded. */
  left: number;
  /** The folder of the app in the couple's Google Drive, when there are files there. */
  driveUrl: string | null;
};

export async function loadDownload(db: Db, weddingId: string): Promise<DownloadPage> {
  const services = await db
    .from("photo_services")
    .select("id, kind, state, config")
    .eq("wedding_id", weddingId);
  if (services.error) throw services.error;
  const live = new Map(services.data.filter((s) => s.state !== "off").map((s) => [s.id, s]));
  const stored = await readFiles(db, weddingId);

  const files: PageFile[] = [];
  let hidden = 0;
  let folder: string | null = null;
  for (const { id, number, name, bytes, serviceId, hidden: unseen } of stored) {
    const service = live.get(serviceId);
    if (!service) continue;
    const space = service.kind as Space;
    files.push({ id, number, name, bytes, space });
    if (unseen) hidden += 1;
    if (space === "drive") {
      const folderId = (service.config as { folderId?: unknown } | null)?.folderId;
      if (typeof folderId === "string") folder = folderId;
    }
  }
  return {
    files,
    hidden,
    left: stored.length - files.length,
    driveUrl: folder && `https://drive.google.com/drive/folders/${encodeURIComponent(folder)}`,
  };
}
