import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { palettesOf, STYLES, sampleContent, type PaletteNumber } from "@/domain/invites";
import type { SceneModule } from "./kit";
import { wayOut } from "./envelope";
import { NOIR_TINTS, keyLight, noir } from "./noir";
import { createPen, inviteLines } from "./text";
import { WAX_TINTS, wax } from "./wax";

/** No GPU and no canvas here: drawing calls go nowhere, the 3D objects are real. The pixels are checked in e2e (T14). */
function fakeCanvas() {
  const c = { width: 0, height: 0, getContext: () => g };
  const image = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(200) });
  const own: Record<string, unknown> = {
    createImageData: image,
    getImageData: (_x: number, _y: number, w: number, h: number) => image(w, h),
    measureText: (text: string) => ({ width: text.length * 20 }),
    createPattern: () => ({}),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    letterSpacing: "0px",
  };
  const g = new Proxy(own, { get: (t, k) => t[k as string] ?? (() => undefined), set: () => true });
  return c;
}
beforeAll(() => vi.stubGlobal("document", { createElement: fakeCanvas }));
afterAll(() => vi.unstubAllGlobals());

function build(module: SceneModule, event: "wedding" | "party", palette: PaletteNumber) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 0.8, 0.1, 80);
  const content = sampleContent(event, { palette });
  const update = module.build({
    scene,
    content,
    lines: inviteLines(content),
    pen: createPen({ garamond: "serif", italiana: "serif" }),
    own: (resource) => resource,
    studio: () => new THREE.Texture(),
  });
  /** Everything that moves. */
  const picture = (t: number, time: number) => {
    update(t, time, camera);
    const state: unknown[] = [camera.position.toArray(), camera.rotation.toArray()];
    scene.traverse((o) => {
      state.push(o.visible, o.position.toArray(), o.rotation.toArray(), o.scale.toArray());
      if (o instanceof THREE.InstancedMesh) state.push([...o.instanceMatrix.array]);
      if (o instanceof THREE.Light) state.push(o.intensity);
    });
    return JSON.stringify(state);
  };
  return { scene, picture };
}

const SCENES = [
  ["ceralacca", wax, "wedding", WAX_TINTS],
  ["nero-oro", noir, "party", NOIR_TINTS],
] as const;

describe.each(SCENES)("%s", (style, module, event, tints) => {
  it("is a pure function of time: page and video show the same picture", () => {
    const one = build(module, event, 1);
    const times = [-1, 1.4, 2.4, 3.2, 4.4, 5, module.poster];
    const forward = times.map((t) => one.picture(t, t + 3));
    const backwards = [...times].reverse().map((t) => one.picture(t, t + 3));
    expect(backwards.reverse()).toEqual(forward);
    expect(build(module, event, 1).picture(4.4, 7.4)).toBe(forward[4]);
    expect(new Set(forward).size).toBe(times.length);
  });
  it("has one set of materials for each palette of STYLES", () => {
    expect(tints).toHaveLength(STYLES[style].palettes.length);
    for (const { palette } of palettesOf(STYLES[style])) {
      const { background } = build(module, event, palette).scene;
      expect(`#${(background as THREE.Color).getHexString()}`).toBe(tints[palette - 1]!.ground);
    }
  });
  it("is over before the end and readable at the poster", () => {
    expect(module.readable).toBeLessThan(module.poster);
    expect(module.poster).toBeLessThan(module.length);
    expect(module.length).toBeLessThanOrEqual(10);
  });
});

it("the envelope leaves the frame completely on any phone", () => {
  for (const aspect of [0.8, 0.5625, 0.462, 0.42, 0.36]) {
    const half = Math.tan((34 * Math.PI) / 360) * Math.max(1, 0.76 / aspect) * 8.9;
    const fov = (Math.atan(half / 8.9) * 360) / Math.PI;
    // tip of the open flap, 2.57 over the centre of the envelope, against the lower edge of the frame
    expect(-0.1 - wayOut(fov) + 2.57).toBeLessThan(-half);
  }
  expect(wayOut(34)).toBe(6.4);
});

it("the light of Nero e oro swells once: it never flashes", () => {
  const values = Array.from({ length: 600 }, (_, i) => keyLight(i / 60));
  const turns = values.filter((v, i) => i > 0 && i < 599 && v > values[i - 1]! && v >= values[i + 1]!);
  expect(turns).toHaveLength(1);
});

describe("source rules", () => {
  const root = join(__dirname, "..");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
  const read = (file: string) => readFileSync(join(root, file), "utf8");
  it("three.js is imported by the scene files only, and the scenes only on demand", () => {
    for (const file of files.filter((f) => !f.startsWith("scene"))) {
      expect(read(file), file).not.toMatch(/from "three|from "[^"]*scene\/(stage|kit|envelope|wax|noir|roses|rings|champagne|lights)"(?<!import type[^;]*)/);
    }
    for (const file of ["scene/text.ts", "scene/quality.ts"]) expect(read(file)).not.toMatch(/from "three/);
  });
  it("no chance, network or code from strings in the scenes", () => {
    for (const file of files.filter((f) => f.startsWith("scene"))) {
      expect(read(file), file).not.toMatch(/Math\.random|Date\.now|\bfetch\(|XMLHttpRequest|\beval\(|new Function|https?:\/\//);
    }
  });
});
