import type { DressColour, ImageSlot, MapDrawing, PagePart } from "@/domain/page/contract";

export type { ActionResult, VersionedResult } from "@/features/decisions/types";
export type { Db } from "@/features/guests/data";

/** One part as the couple's page holds it; `version` 0 = never written. */
export interface PartView {
  version: number;
  visible: boolean;
  body: string | null;
  note: string | null;
  lat: number | null;
  lon: number | null;
  map: MapDrawing | null;
  colours: DressColour[];
  /** `place` only: false = the chosen location changed since, so the guests see no place. */
  confirmed: boolean;
}

export interface PhotoView {
  version: number;
  stamp: string;
  width: number;
  height: number;
  /** ISO; when it was chosen. */
  updatedAt: string;
}

export interface PageData {
  parts: Record<PagePart, PartView>;
  photos: Record<ImageSlot, PhotoView | null>;
  canWrite: boolean;
  /** The chosen location of Scelte: its name heads the place section. */
  location: { id: string; name: string; comune: string | null } | null;
  /** The two map services, as configured. */
  searchOn: boolean;
  tilesOn: boolean;
  /** The other sections of the guests' page; null = not readable, no row. */
  programme: { visible: boolean; count: number | null } | null;
  gifts: { visible: boolean; count: number } | null;
  guestPhotos: { on: boolean } | null;
}

/** `off` = the database has no wedding page yet (release in progress). */
export type PageLoad = { status: "off" } | { status: "error" } | ({ status: "ready" } & PageData);
