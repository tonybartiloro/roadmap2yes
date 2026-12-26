import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { palettesOf, STYLES, sampleContent, type PaletteNumber } from "@/domain/invites";
import { CHAMPAGNE_TINTS, TOAST, besideWords, champagne, toastLight, travelled } from "./champagne";
import type { SceneModule } from "./kit";
import { LIGHTS_TINTS, lights, wake } from "./lights";
import { createPen, inviteLines } from "./text";

/** No GPU and no canvas here: drawing calls go nowhere, the 3D objects are real. `written` keeps the texts. */
const written: string[] = [];
function fakeCanvas() {
  const c = { width: 0, height: 0, getContext: () => g };
  const image = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
  const own: Record<string, unknown> = {
    createImageData: image,
    getImageData: (_x: number, _y: number, w: number, h: number) => image(w, h),
    measureText: (text: string) => ({ width: text.length * 20 }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    fillText: (text: string) => written.push(text),
    letterSpacing: "0px",
  };
  const g = new Proxy(own, { get: (t, k) => t[k as string] ?? (() => undefined), set: () => true });
  return c;
}
beforeAll(() => vi.stubGlobal("document", { createElement: fakeCanvas }));
afterAll(() => vi.unstubAllGlobals());

function build(module: SceneModule, palette: PaletteNumber) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 0.8, 0.1, 80);
  const content = sampleContent("party", { palette });
  const update = module.build({
    scene,
    content,
    lines: inviteLines(content),
    pen: createPen({ garamond: "serif", italiana: "serif" }),
    own: (resource) => resource,
    studio: () => new THREE.Texture(),
  });
  /** Everything that moves or changes colour. */
  const picture = (t: number, time: number) => {
    update(t, time, camera);
    const state: unknown[] = [camera.position.toArray(), camera.rotation.toArray()];
    scene.traverse((o) => {
      state.push(o.visible, o.position.toArray(), o.rotation.toArray(), o.scale.toArray());
      if (o instanceof THREE.InstancedMesh) state.push(o.count, [...o.instanceMatrix.array], [...(o.instanceColor?.array ?? [])]);
      if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) state.push((o.material as THREE.Material).opacity);
      if (o instanceof THREE.Light) state.push(o.intensity);
    });
    return JSON.stringify(state);
  };
  /** The stage tells the scene how dense its pixels are by drawing it. */
  const drawnAt = (density: number) =>
    scene.onBeforeRender({ getPixelRatio: () => density } as THREE.WebGLRenderer, scene, camera, null as never, null as never, null as never);
  const shown = () => {
    let count = 0;
    scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) count += o.count;
      if (o instanceof THREE.Sprite && o.visible) count++;
    });
    return count;
  };
  return { scene, picture, drawnAt, shown };
}

const SCENES = [
  ["champagne", champagne, CHAMPAGNE_TINTS],
  ["luci", lights, LIGHTS_TINTS],
] as const;

describe.each(SCENES)("%s", (style, module, tints) => {
  it("is a pure function of time: page and video show the same picture", () => {
    const one = build(module, 1);
    const times = [-1, 1.2, 1.85, 2.4, 3.2, 4.4, 6, module.poster, 40];
    const forward = times.map((t) => one.picture(t, t + 3));
    const backwards = [...times].reverse().map((t) => one.picture(t, t + 3));
    expect(backwards.reverse()).toEqual(forward);
    expect(build(module, 1).picture(4.4, 7.4)).toBe(forward[5]);
    expect(new Set(forward).size).toBe(times.length);
  });
  it("has one set of materials for each palette of STYLES", () => {
    expect(tints).toHaveLength(STYLES[style].palettes.length);
    expect(new Set(tints.map((tint) => JSON.stringify(tint))).size).toBe(tints.length);
    for (const { palette } of palettesOf(STYLES[style])) {
      const { background } = build(module, palette).scene;
      expect(`#${(background as THREE.Color).getHexString()}`).toBe(tints[palette - 1]!.ground);
    }
  });
  it("writes the texts of the invitation and never the answer, which cannot be tapped there", () => {
    written.length = 0;
    build(module, 1);
    const content = sampleContent("party");
    const all = written.join(" ");
    for (const text of [...content.names, ...content.couple, content.dayText.toLocaleUpperCase("it"), content.placeText]) expect(all).toContain(text);
    expect(all).not.toMatch(/ci sar/i);
  });
  it("draws less when the stage lowers its pixels, and the same amount at any fixed density", () => {
    const one = build(module, 1);
    const at = (density: number) => {
      one.drawnAt(density);
      one.picture(6, 9);
      return one.shown();
    };
    const full = at(2);
    const middle = at(1.5);
    const least = at(1);
    expect(middle).toBeLessThan(full);
    expect(least).toBeLessThan(middle);
    const video = build(module, 1);
    video.drawnAt(1);
    video.picture(6, 9);
    expect(video.shown()).toBe(full);
  });
  it("the glass never hides what is behind it: lights and trees are in the picture that it blurs", () => {
    const one = build(module, 1);
    for (const t of [3.4, 4, module.poster]) {
      one.picture(t, t + 3);
      let panes = 0;
      const lost: string[] = [];
      one.scene.updateMatrixWorld(true);
      let glassZ = 0;
      one.scene.traverse((o) => {
        const { material } = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
        if (!material?.transmission || !material.transparent) return;
        panes++;
        glassZ = o.getWorldPosition(new THREE.Vector3()).z;
        expect(material.depthWrite).toBe(false);
      });
      expect(panes).toBe(1);
      one.scene.traverseVisible((o) => {
        const { material } = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
        // three.js leaves transparent things out of it; 0.5: the shadow of the glass itself is just behind
        if (material?.transparent && o.getWorldPosition(new THREE.Vector3()).z < glassZ - 0.5) lost.push(o.type);
      });
      expect(lost).toEqual([]);
    }
  });
  it("is over before the end and readable at the poster", () => {
    expect(module.readable).toBeLessThan(module.poster);
    expect(module.poster).toBeLessThan(module.length);
    expect(module.length).toBeLessThanOrEqual(10);
  });
});

describe("the toast", () => {
  it("lights up once", () => {
    const values = Array.from({ length: 600 }, (_, i) => toastLight(i / 60));
    const tops = values.filter((v, i) => i > 0 && i < 599 && v > values[i - 1]! + 1e-9 && v > values[i + 1]! + 1e-9);
    expect(tops).toHaveLength(1);
    expect(toastLight(TOAST - 1)).toBeLessThan(0.001);
  });
  it("bubbles slow down but never stop, without a jump at the end of the animation", () => {
    const pace = (t: number) => (travelled(t + 0.01) - travelled(t)) / 0.01;
    expect(travelled(1)).toBe(0);
    expect(pace(2)).toBeGreaterThan(pace(6));
    expect(pace(9.49)).toBeCloseTo(pace(9.51), 1);
    expect(pace(300)).toBeCloseTo(pace(10), 5);
    expect(pace(300)).toBeGreaterThan(0.5);
  });
  it("bubbles leave the place of the words and stay around them", () => {
    const half = Array.from({ length: 48 }, (_, row) => (row > 8 && row < 40 ? 1 : 0));
    expect(besideWords(half, 0, 0, 1.2, 0.1)).toBe(0);
    expect(besideWords(half, 1.05, 0, 1.2, 0.1)).toBe(0);
    expect(besideWords(half, 1.6, 0, 1.2, 0.1)).toBe(1);
    expect(besideWords(half, 0, 2.4, 1.2, 0.1)).toBe(1);
    // nearer to the guest: the same place looks further out
    expect(besideWords(half, 0.95, 0, 2.8, 0.05)).toBeGreaterThan(besideWords(half, 0.95, 0, -3, 0.05));
  });
});

it("a bulb catches, hesitates once, then stays on", () => {
  expect(wake(-0.01)).toBe(0);
  expect(wake(0.1)).toBeLessThan(wake(0.05));
  for (let d = 0.13; d < 3; d += 0.05) expect(wake(d + 0.05)).toBeGreaterThanOrEqual(wake(d));
  expect(wake(3)).toBe(1);
});
