import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fakeTile, type FakeFeature } from "../../../../tests/fixtures/map/encode";
import { pickMap, type MapDrawing } from "../contract";
import { drawFromTiles, MAP_MAX_BYTES } from "./draw";
import { tilesFor } from "./frame";
import { insideMap, labelBox, obstacles, overlap, PHONE_WIDTH } from "./labels";
import { readTile } from "./tile";

/** The main square of Fiesole, a public place. */
const FIESOLE = { lat: 43.8069, lon: 11.2932 };

const fiesole = () =>
  tilesFor(FIESOLE).map((tile) => ({
    ...tile,
    bytes: new Uint8Array(
      readFileSync(
        new URL(
          `../../../../tests/fixtures/map/fiesole_14_${tile.x}_${tile.y}.mvt`,
          import.meta.url,
        ),
      ),
    ),
  }));

/** A made-up drawing from one tile covering the middle of the frame. */
function drawFake(layers: Record<string, FakeFeature[]>): MapDrawing | null {
  const bytes = fakeTile(layers);
  return (
    drawFromTiles(
      FIESOLE,
      tilesFor(FIESOLE).map((tile) => ({ ...tile, bytes })),
    )?.drawing ?? null
  );
}

function expectClean(drawing: MapDrawing): void {
  for (const width of [PHONE_WIDTH, 280, 390, 560, 720]) {
    const shown = drawing.labels.filter((label) => label.phone || width >= 560);
    const boxes = shown.map((label) => labelBox(label, width));
    boxes.forEach((box, i) => {
      const who = `${shown[i]!.text} at ${width}`;
      expect(insideMap(box, width), `${who} is cut`).toBe(true);
      expect(
        obstacles(width).some((other) => overlap(box, other)),
        `${who} covers the pin, the attribution or a corner`,
      ).toBe(false);
      expect(
        boxes.some((other, j) => j !== i && overlap(box, other)),
        `${who} covers another name`,
      ).toBe(false);
    });
  }
}

describe("drawFromTiles, Fiesole", () => {
  const drawing = drawFromTiles(FIESOLE, fiesole())!.drawing;

  it("gives a drawing the page accepts, within the weight", () => {
    expect(tilesFor(FIESOLE)).toHaveLength(4);
    expect(pickMap(drawing)).toEqual(drawing);
    expect(new TextEncoder().encode(JSON.stringify(drawing)).length).toBeLessThanOrEqual(
      MAP_MAX_BYTES,
    );
    for (const layer of ["green", "buildings", "minor", "main"] as const) {
      expect(drawing.paths[layer].length).toBeGreaterThan(100);
    }
  });

  it("names a few places and roads, none cut or covered at any width", () => {
    const texts = drawing.labels.map((label) => label.text);
    expect(texts).toContain("Fiesole");
    expect(drawing.labels.filter((label) => label.phone).length).toBeGreaterThanOrEqual(2);
    expect(texts.length).toBeLessThanOrEqual(12);
    expect(new Set(texts).size).toBe(texts.length);
    expectClean(drawing);
  });
});

describe("drawFromTiles, made-up tiles", () => {
  const square = (x: number, y: number, size: number) => [
    x,
    y,
    x + size,
    y,
    x + size,
    y + size,
    x,
    y + size,
  ];

  it("stays within the weight when the area is very dense", () => {
    const buildings: number[][] = [];
    for (let x = 0; x < 4096; x += 40) {
      for (let y = 0; y < 4096; y += 40) buildings.push(square(x, y, 25 + ((x + y) % 7)));
    }
    const drawing = drawFake({ buildings: [{ type: 3, parts: buildings }] })!;
    const weight = new TextEncoder().encode(JSON.stringify(drawing)).length;
    expect(weight).toBeLessThanOrEqual(MAP_MAX_BYTES);
    expect(weight).toBeGreaterThan(MAP_MAX_BYTES * 0.9);
    expect(pickMap(drawing)).not.toBeNull();
  });

  it("adds tracks and paths only where there is little else", () => {
    const across = (y: number) => [0, y, 4095, y];
    const road = (kind: string, y: number): FakeFeature => ({
      type: 2,
      tags: { kind },
      parts: [across(y)],
    });
    const quiet = drawFake({ streets: [road("track", 2000)] })!;
    expect(quiet.paths.minor).not.toBe("");
    const busy = Array.from({ length: 12 }, (_, i) => road("residential", 200 + i * 300));
    const without = drawFake({ streets: busy })!;
    const withTrack = drawFake({ streets: [...busy, road("track", 2150)] })!;
    expect(withTrack.paths.minor).toBe(without.paths.minor);
  });

  it("leaves tunnels out, and keeps names as plain short text", () => {
    const line = [0, 1000, 4095, 1000];
    expect(
      drawFake({ streets: [{ type: 2, tags: { kind: "primary", tunnel: true }, parts: [line] }] }),
    ).toBeNull();
    const drawing = drawFake({
      streets: [{ type: 2, tags: { kind: "primary" }, parts: [line] }],
      place_labels: [
        { type: 1, tags: { kind: "village", name: "<b>Borgo‮\u0007</b>" }, parts: [[2000, 3000]] },
        { type: 1, tags: { kind: "village", name: "x".repeat(200) }, parts: [[1000, 3000]] },
      ],
    });
    for (const label of drawing?.labels ?? []) {
      expect(label.text).toBe("<b>Borgo </b>");
    }
  });

  it("never puts many names on top of each other", () => {
    const places: FakeFeature[] = [];
    for (let x = 100; x < 4096; x += 180) {
      for (let y = 100; y < 4096; y += 180) {
        places.push({
          type: 1,
          tags: { kind: "hamlet", name: `Podere ${x}-${y}` },
          parts: [[x, y]],
        });
      }
    }
    const drawing = drawFake({
      place_labels: places,
      streets: [{ type: 2, tags: { kind: "primary" }, parts: [[0, 0, 4095, 4095]] }],
    })!;
    expect(drawing.labels.length).toBeGreaterThan(5);
    expectClean(drawing);
  });

  it("is null on an empty area", () => {
    expect(drawFake({})).toBeNull();
    expect(drawFromTiles(FIESOLE, [])).toBeNull();
    expect(drawFromTiles({ lat: 89, lon: 0 }, fiesole())).toBeNull();
  });
});

describe("an area with nothing to tell where it is", () => {
  const track: FakeFeature = { type: 2, tags: { kind: "track" }, parts: [[0, 3000, 4095, 3000]] };
  const tiles = (layers: Record<string, FakeFeature[]>) =>
    tilesFor(FIESOLE).map((tile) => ({ ...tile, bytes: fakeTile(layers) }));

  it("is lost without a main road or the name of a settlement", () => {
    expect(drawFromTiles(FIESOLE, tiles({ streets: [track] }))!.lost).toBe(true);
    const road = { ...track, tags: { kind: "secondary" } };
    expect(drawFromTiles(FIESOLE, tiles({ streets: [road] }))!.lost).toBe(false);
  });

  it("counts a hamlet, not a lone farm", () => {
    const named = (kind: string) =>
      drawFromTiles(
        FIESOLE,
        tiles({
          streets: [track],
          place_labels: [{ type: 1, tags: { kind, name: "Borgo" }, parts: [[3900, 3900]] }],
        }),
      )!;
    expect(named("hamlet").drawing.labels[0]?.phone).toBe(true);
    expect(named("hamlet").lost).toBe(false);
    expect(named("isolated_dwelling").lost).toBe(true);
  });

  it("is then drawn 3200 metres wide, from at most four tiles of the zoom below", () => {
    const wide = tilesFor(FIESOLE, 3200);
    expect(wide.length).toBeLessThanOrEqual(4);
    expect(wide.every((tile) => tile.z === 13)).toBe(true);
    const bytes = fakeTile({ streets: [track] });
    const drawing = drawFromTiles(
      FIESOLE,
      wide.map((tile) => ({ ...tile, bytes })),
      3200,
    )!.drawing;
    expect(drawing.metres).toBe(3200);
    expect(pickMap(drawing)).toEqual(drawing);
    expect(pickMap({ ...drawing, metres: 6400 })).toBeNull();
  });
});

describe("untrusted tiles", () => {
  const tile = fiesole()[0]!;
  const all = new Set(["streets", "buildings", "land"]);

  it("is null, never an exception, on broken bytes", () => {
    expect(readTile(new Uint8Array([0x1a, 0xff, 0xff, 0xff, 0x7f, 1]), all)).toBeNull();
    expect(readTile(new TextEncoder().encode("<html>error</html>"), all)).toBeNull();
    for (const length of [1, 7, 100, 1001, tile.bytes.length - 3]) {
      expect(() => readTile(tile.bytes.subarray(0, length), all)).not.toThrow();
    }
    expect(drawFromTiles(FIESOLE, [{ ...tile, bytes: tile.bytes.subarray(0, 1001) }])).toBeNull();
  });

  it("never throws on damaged bytes", () => {
    let seed = 7;
    const random = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below;
    for (let round = 0; round < 150; round++) {
      const bytes = tile.bytes.slice();
      for (let i = 0; i < 1 + (round % 20); i++) bytes[random(bytes.length)] = random(256);
      const drawing = drawFromTiles(FIESOLE, [{ ...tile, bytes }])?.drawing;
      if (drawing) expect(pickMap(drawing)).not.toBeNull();
    }
  }, 20_000);
});
