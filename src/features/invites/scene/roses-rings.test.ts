import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { palettesOf, STYLES, sampleContent, type InviteInput } from "@/domain/invites";
import type { SceneModule } from "./kit";
import { RINGS_TINTS, engraving, glintLight, rings, sceneClock } from "./rings";
import { ROSES_TINTS, roses } from "./roses";
import { createPen, inviteLines } from "./text";

/** As in scenes.test.ts: drawing calls go nowhere (the words are kept), the 3D objects are real. */
const written: string[] = [];
function fakeCanvas() {
  const c = { width: 0, height: 0, getContext: () => g };
  const own: Record<string, unknown> = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    measureText: (text: string) => ({ width: text.length * 20 }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    fillText: (text: string) => void written.push(text),
    letterSpacing: "0px",
  };
  const g = new Proxy(own, { get: (t, k) => t[k as string] ?? (() => undefined), set: () => true });
  return c;
}
beforeAll(() => vi.stubGlobal("document", { createElement: fakeCanvas }));
afterAll(() => vi.unstubAllGlobals());

function build(module: SceneModule, input: Partial<InviteInput> = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 0.8, 0.1, 80);
  const content = sampleContent("wedding", input);
  const owned: { dispose(): void }[] = [];
  const update = module.build({
    scene,
    content,
    lines: inviteLines(content),
    pen: createPen({ garamond: "serif", italiana: "serif" }),
    own: (resource) => (owned.push(resource), resource),
    studio: () => new THREE.Texture(),
  });
  const draw = (t: number, time: number) => update(t, time, camera);
  const picture = (t: number, time: number) => {
    draw(t, time);
    const state: unknown[] = [camera.position.toArray(), camera.rotation.toArray(), scene.environmentRotation.toArray()];
    scene.traverse((o) => {
      state.push(o.visible, o.position.toArray(), o.rotation.toArray(), o.scale.toArray());
      if (o instanceof THREE.InstancedMesh) state.push([...o.instanceMatrix.array]);
      else if (o instanceof THREE.Mesh) {
        const { z, opacity, roughness } = { z: (o.geometry as THREE.BufferGeometry).getAttribute("position").getZ(40), ...o.material };
        state.push(z, opacity, roughness);
      }
      if (o instanceof THREE.DirectionalLight) state.push(o.shadow.intensity);
    });
    return JSON.stringify(state);
  };
  /** What the renderer does before a frame, with this many pixels per point. */
  const frameAt = (density: number) =>
    scene.onBeforeRender({ getPixelRatio: () => density } as THREE.WebGLRenderer, scene, camera, null as never, null as never, null as never);
  const triangles = () => {
    let sum = 0;
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) sum += ((o.geometry as THREE.BufferGeometry).index?.count ?? 0) * (o instanceof THREE.InstancedMesh ? o.count : 1);
    });
    return sum;
  };
  return { scene, owned, draw, picture, frameAt, triangles };
}

describe.each([
  ["fioritura", roses, ROSES_TINTS],
  ["fedi", rings, RINGS_TINTS],
] as const)("%s", (style, module, tints) => {
  it("is a pure function of time: page and video show the same picture", () => {
    const one = build(module);
    const times = [-1, 0.8, 1.6, 2.4, 3.2, 4.2, 5.4, module.poster];
    const forward = times.map((t) => one.picture(t, t + 3));
    const backwards = [...times].reverse().map((t) => one.picture(t, t + 3));
    expect(backwards.reverse()).toEqual(forward);
    expect(build(module).picture(4.2, 7.2)).toBe(forward[5]);
    expect(new Set(forward).size).toBe(times.length);
  });
  it("does not jump at the tap", () => {
    const { scene, draw } = build(module);
    const turns = (t: number) => {
      draw(t, 3);
      const all: number[] = [];
      scene.traverse((o) => void all.push(o.rotation.x, o.rotation.y, o.rotation.z, o.position.x, o.position.y, o.position.z));
      return all;
    };
    const before = turns(-0.001);
    turns(0.001).forEach((v, i) => expect(Math.abs(v - before[i]!)).toBeLessThan(0.01));
  });
  it("has one set of materials for each palette of STYLES", () => {
    expect(tints).toHaveLength(STYLES[style].palettes.length);
    for (const { palette } of palettesOf(STYLES[style])) {
      const background = build(module, { style, palette }).scene.background as THREE.Color;
      expect(`#${background.getHexString()}`).toBe(tints[palette - 1]!.back);
    }
  });
  it("uses simpler shapes only once the stage has lowered the density", () => {
    const { draw, frameAt, triangles } = build(module);
    const after = (density: number) => {
      frameAt(density);
      draw(3, 3);
      return triangles();
    };
    const full = after(2);
    expect(after(2)).toBe(full);
    expect(after(1.5)).toBeLessThan(full * 0.8);
    // a video has a fixed low density: full shapes
    expect(build(module).triangles()).toBe(full);
  });
  it("gives the stage every shape that may be out of the scene when it is freed", () => {
    const { scene, owned, draw } = build(module);
    draw(3, 3);
    const inScene = new Set<unknown>();
    scene.traverse((o) => o instanceof THREE.Mesh && inScene.add(o.geometry));
    expect(owned.some((resource) => !inScene.has(resource))).toBe(true);
  });
  it("prints every one of twelve names, closed and open", () => {
    written.length = 0;
    const names = ["Anna", "Luca", "Marta", "Paolo", "Sofia", "Leo", "Nina", "Anna", "Luca", "Marta", "Paolo", "Sofia"];
    build(module, { people: names.map((firstName) => ({ firstName, category: "adult" as const })) });
    const all = written.join(" ");
    for (const name of new Set(names)) {
      const times = names.filter((n) => n === name).length * 2;
      expect(all.split(name).length - 1, name).toBeGreaterThanOrEqual(times);
    }
  });
});

describe("the engraving of the rings", () => {
  const of = (input: Partial<InviteInput>) => {
    const content = sampleContent("wedding", input);
    return engraving(content, inviteLines(content));
  };
  it("has the couple and the date", () => expect(of({})).toBe("Jolanda & Tito  ·  12 giugno 2027"));
  it("has the couple only without a date", () => expect(of({ date: null })).toBe("Jolanda & Tito"));
  it("has one name with one partner", () => expect(of({ partner2: null, date: null })).toBe("Jolanda"));
});

it("the light glints twice, more than a second apart", () => {
  const values = Array.from({ length: 600 }, (_, i) => glintLight(sceneClock(i / 60)));
  const peaks = values.flatMap((v, i) => (i > 0 && i < 599 && v > 0.01 && v > values[i - 1]! && v >= values[i + 1]! ? [i / 60] : []));
  expect(peaks).toHaveLength(2);
  expect(peaks[1]! - peaks[0]!).toBeGreaterThan(1);
});
