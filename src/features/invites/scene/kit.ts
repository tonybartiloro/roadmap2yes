import * as THREE from "three";
import type { InviteContent } from "@/domain/invites";
import type { Ctx, InviteLines, Pen } from "./text";

/** Tools shared by the scenes: time, canvas textures, materials, light. Ported from the approved prototype. */

// ---- contract of a scene

/** `t` = seconds from the opening (negative: closed, waiting). `time` = seconds that always run (breath, petals). */
export type SceneUpdate = (t: number, time: number, camera: THREE.PerspectiveCamera) => void;

export type SceneContext = Readonly<{
  scene: THREE.Scene;
  content: InviteContent;
  lines: InviteLines;
  pen: Pen;
  /** What metal and wax reflect. Freed by the stage. */
  studio(panels: readonly Panel[], ambient?: string): THREE.Texture;
  /** For anything that is not reachable from the meshes, lights and materials of `scene` when it is disposed. */
  own<T extends { dispose(): void }>(resource: T): T;
}>;

export type SceneModule = Readonly<{
  /** Seconds of the animation; after it the invitation stays open and only breathes. */
  length: number;
  /** From here on every line of the invitation is complete and stays so, while the rest goes on: "Rispondi" may appear. */
  readable: number;
  /** The moment with everything readable: still image, last frame. */
  poster: number;
  exposure: number;
  /** Strength, radius, threshold. */
  bloom: readonly [number, number, number];
  /** Builds the scene and returns a PURE function of time: same `t` and `time`, same picture, in any order. */
  build(ctx: SceneContext): SceneUpdate;
}>;

// ---- time

export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export type Ease = (x: number) => number;
export const ease = {
  io: (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2),
  out: (x) => 1 - (1 - x) ** 3,
  soft: (x) => 0.5 - Math.cos(Math.PI * x) / 2,
  back: (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2,
} satisfies Record<string, Ease>;
/** 0 before `a`, 1 after `b`, eased in between. */
export const seg = (t: number, a: number, b: number, e: Ease = ease.io): number => e(clamp((t - a) / (b - a)));
/** Repeatable "random" number 0..1: the same invitation is the same everywhere. */
export const rnd = (i: number): number => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// ---- quality

/** 1 at the first quality step, less when the stage has lowered the density of its pixels. Fixed for video and GIF. */
export function abundance(scene: THREE.Scene): () => number {
  let most = 0;
  let share = 1;
  scene.onBeforeRender = (renderer) => {
    const density = renderer.getPixelRatio();
    most = Math.max(most, density);
    share = density / most;
  };
  return () => share;
}

/** True once the stage has lowered the density: the scene can use simpler shapes. */
export function slowDevice(scene: THREE.Scene): () => boolean {
  const share = abundance(scene);
  return () => share() < 1;
}

// ---- drawing

export type Draw = (g: Ctx, w: number, h: number) => void;

export function canvas(w: number, h: number, draw: Draw): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) throw new Error("invite: no 2d canvas");
  draw(g, w, h);
  return c;
}
/** Gives back the pixels of a canvas used only to draw another one: phones have little room for them. */
const release = (c: HTMLCanvasElement) => {
  c.width = c.height = 0;
};

/** A blur every browser has: Safari ignores canvas `filter` but draws soft shadows. Only the shadow is seen. */
export function blurred(g: Ctx, px: number, color: string, draw: () => void): void {
  g.save();
  g.shadowColor = color;
  g.shadowBlur = px * 2;
  g.shadowOffsetX = 6000;
  g.translate(-6000, 0);
  draw();
  g.restore();
}

export function tex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** `tex` that repeats. */
export function tiled(c: HTMLCanvasElement, x = 1, y = x, srgb = false): THREE.CanvasTexture {
  const t = tex(c, srgb);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(x, y);
  return t;
}

/** Grey grain between `a` and `b`, with paper fibres. */
export const noise = (w: number, h: number, a: number, b: number, fibres = 0): HTMLCanvasElement =>
  canvas(w, h, (g) => {
    const image = g.createImageData(w, h);
    const { data } = image;
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = a + (b - a) * rnd(i * 1.37);
      data[i * 4 + 3] = 255;
    }
    g.putImageData(image, 0, 0);
    g.globalAlpha = 0.22;
    g.lineWidth = 0.8;
    for (let i = 0; i < fibres; i++) {
      const x = rnd(i) * w;
      const y = rnd(i + 9.1) * h;
      const k = rnd(i + 3.3) * 6.28;
      const l = 6 + rnd(i + 5) * 22;
      g.strokeStyle = i % 2 ? "#fff" : "#555";
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(
        x + Math.cos(k) * l,
        y + Math.sin(k) * l,
        x + Math.cos(k + 0.5) * l * 1.8,
        y + Math.sin(k + 0.5) * l * 1.8,
      );
      g.stroke();
    }
  });

const fill = (g: Ctx, w: number, h: number, style: string | CanvasPattern) => {
  g.fillStyle = style;
  g.fillRect(0, 0, w, h);
};
/** White on black: an alpha or height map. */
export const mask = (w: number, h: number, draw: Draw): HTMLCanvasElement =>
  canvas(w, h, (g) => {
    fill(g, w, h, "#000");
    g.textAlign = "center";
    g.fillStyle = g.strokeStyle = "#fff";
    draw(g, w, h);
  });

// ---- materials

export type FoilOptions = Readonly<{
  rough?: number;
  bump?: number;
  /** The paper is glass: how much of its colour stays (0..1), with round corners. The foil on it stays whole. */
  glass?: number;
}>;

/** Printed paper with real foil: where there is ink the surface becomes metal and is slightly raised. */
export function foil(
  w: number,
  h: number,
  paper: string,
  ink: string,
  draw: Draw,
  { rough = 0.24, bump = 1.4, glass }: FoilOptions = {},
): THREE.MeshPhysicalMaterial {
  const shape = canvas(w, h, (g) => {
    g.textAlign = "center";
    g.fillStyle = g.strokeStyle = "#fff";
    draw(g, w, h);
  });
  const stamp = (g: Ctx, color: string) => {
    const tinted = canvas(w, h, (q) => {
      q.drawImage(shape, 0, 0);
      q.globalCompositeOperation = "source-in";
      fill(q, w, h, color);
    });
    g.drawImage(tinted, 0, 0);
    release(tinted);
  };
  const fibre = noise(512, 512, 226, 255, 900);
  const color = canvas(w, h, (g) => {
    fill(g, w, h, paper);
    g.globalCompositeOperation = "multiply";
    g.globalAlpha = 0.35;
    fill(g, w, h, g.createPattern(fibre, "repeat")!);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    stamp(g, ink);
  });
  const surface = canvas(w, h, (g) => {
    fill(g, w, h, "rgb(255,232,0)");
    stamp(g, `rgb(255,${rough * 255},255)`);
  });
  const height = canvas(w, h, (g) => {
    fill(g, w, h, "#777");
    g.globalAlpha = 0.25;
    fill(g, w, h, g.createPattern(fibre, "repeat")!);
    g.globalAlpha = 1;
    blurred(g, 1.6, "#fff", () => stamp(g, "#fff"));
  });
  const clear =
    glass === undefined
      ? null
      : canvas(w, h, (g) => {
          fill(g, w, h, "#000");
          const k = Math.round(glass * 255);
          const light = g.createLinearGradient(0, 0, w * 0.5, h);
          light.addColorStop(0, `rgb(0,${Math.min(255, k + 22)},0)`);
          light.addColorStop(1, `rgb(0,${k},0)`);
          g.fillStyle = light;
          rounded(g, 1, 1, w - 2, h - 2, w * CORNER);
          g.fill();
          stamp(g, "#fff");
        });
  release(shape);
  release(fibre);
  const orm = tex(surface, false);
  return new THREE.MeshPhysicalMaterial({
    map: tex(color),
    metalnessMap: orm,
    roughnessMap: orm,
    metalness: 1,
    roughness: 1,
    bumpMap: tex(height, false),
    bumpScale: bump,
    envMapIntensity: 1.15,
    ...(clear ? { alphaMap: tex(clear, false), transparent: true, depthWrite: false } : {}),
  });
}

// ---- glass

/** Round corner of a sheet of glass, over its width. */
export const CORNER = 0.07;
/** Like `roundRect`, which older phones do not have. */
export function rounded(g: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Real frosted glass: what is behind is seen through it, blurred. The stage draws that part at a low resolution. */
export const frost = (rough = 0.42): THREE.MeshPhysicalMaterial =>
  new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: rough,
    transmission: 1,
    thickness: 0.25,
    // the higher, the stronger the blur of the same roughness
    ior: 1.45,
    specularIntensity: 0.35,
    envMapIntensity: 0.3,
    transparent: true,
    // it hides nothing: what is behind is seen through it (`seenThroughGlass`)
    depthWrite: false,
  });

export type GlassLook = Readonly<{
  /** Colour inside the glass and how much of it, 0..1, at the top and at the bottom. */
  tint: string;
  top: number;
  low: number;
  /** Colour of the light on the edge, and its strength 0..1. */
  edge?: string;
  rim: number;
  /** The film tone of the scene greys the whites: more light for a clear glass. */
  power?: number;
  /** Rougher glass, stronger blur. */
  rough?: number;
}>;

const alpha = (hex: string, a: number) => `${hex}${Math.round(clamp(a) * 255).toString(16).padStart(2, "0")}`;

/** The colour inside the glass and the light that runs along its edge. */
export function milk(w: number, h: number, look: GlassLook, corner = CORNER): THREE.MeshBasicMaterial {
  const W = 640;
  const H = Math.round((W * h) / w);
  return new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    color: new THREE.Color().setScalar(look.power ?? 1),
    map: tex(
      canvas(W, H, (g) => {
        const inside = g.createLinearGradient(0, 0, W * 0.6, H);
        inside.addColorStop(0, alpha(look.tint, look.top));
        inside.addColorStop(1, alpha(look.tint, look.low));
        g.fillStyle = inside;
        rounded(g, 2, 2, W - 4, H - 4, W * corner);
        g.fill();
        const edge = g.createLinearGradient(0, 0, W * 0.35, H);
        for (const [at, k] of [[0, 1], [0.35, 0.35], [0.75, 0.2], [1, 0.6]] as const)
          edge.addColorStop(at, alpha(look.edge ?? "#ffffff", look.rim * k));
        g.strokeStyle = edge;
        g.lineWidth = 3;
        g.stroke();
      }),
    ),
  });
}

/**
 * What a sheet of glass shows, blurred, is only what three.js draws as opaque. Lights and cut-out pictures that lie
 * behind it are given to that list, with the same blending; there the order is by hand: `order`, the farthest first.
 */
export function seenThroughGlass(what: THREE.Object3D, order: number): void {
  what.traverse((o) => {
    const { material } = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    if (!material) return;
    if (material.blending === THREE.AdditiveBlending) material.blendDst = THREE.OneFactor;
    material.blending = THREE.CustomBlending;
    // the picture stays exactly opaque: a light that made it "more than opaque" would be a dark spot in the glass
    material.blendSrcAlpha = THREE.ZeroFactor;
    material.blendDstAlpha = THREE.OneFactor;
    material.transparent = false;
    o.renderOrder = order;
  });
}

/** The sheet of glass the words stand on. `show(0)` takes it away, `show(1)` is all of it. `front`: nothing solid hides it. */
export function pane(w: number, h: number, look: GlassLook, shadow = 0.3, front = false): { group: THREE.Group; show(k: number, simple?: boolean): void } {
  const shape = new THREE.Shape();
  const r = w * CORNER;
  const [x, y] = [w / 2, h / 2];
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  const glass = new THREE.Mesh(new THREE.ShapeGeometry(shape, 10), frost(look.rough));
  const inside = plane(w, h, milk(w, h, look), 0, 0, 0.002);
  const below = plane(
    w * 1.3,
    h * 1.3,
    new THREE.MeshBasicMaterial({
      color: "#000000",
      transparent: true,
      depthWrite: false,
      alphaMap: tex(
        mask(260, Math.round((260 * h) / w), (g, W, H) => {
          blurred(g, 9, "#fff", () => {
            rounded(g, W * 0.125, H * 0.125, W * 0.75, H * 0.75, 14);
            g.fill();
          });
          // only around the sheet: under it, it would make the glass grey
          g.fillStyle = "#000";
          rounded(g, W * 0.12, H * 0.12 - (0.12 / (h * 1.3)) * H, W * 0.76, H * 0.76, W * 0.76 * CORNER);
          g.fill();
        }),
        false,
      ),
    }),
    0,
    -0.12,
    -0.02,
  );
  const group = new THREE.Group();
  group.add(below, glass, inside);
  if (front) for (const m of [below, glass, inside]) m.material.depthFunc = THREE.AlwaysDepth;
  return {
    group,
    show(k, simple = false) {
      group.visible = k > 0;
      glass.visible = !simple;
      glass.material.opacity = inside.material.opacity = k;
      below.material.opacity = k * shadow;
    },
  };
}

/**
 * Plain ink on nothing, to lay over paper. White paper glows (bloom), and that light falls on the letters too: the
 * darkest ink came out mid brown. `glow` is taken away beforehand, below zero if needed: the frame is in floating
 * point until the last pass.
 */
export function inked(w: number, h: number, draw: Draw, color: string, glow = 0): THREE.MeshBasicMaterial {
  const ink = new THREE.Color(color);
  ink.setRGB(ink.r - glow, ink.g - glow, ink.b - glow, THREE.LinearSRGBColorSpace);
  return new THREE.MeshBasicMaterial({ color: ink, alphaMap: tex(mask(w, h, draw), false), transparent: true, depthWrite: false });
}

/** Gold lettering with nothing behind it: real metal, so a passing light runs along the names. */
export function lettering(w: number, h: number, draw: Draw, ink = "#e9bd72"): THREE.MeshPhysicalMaterial {
  const a = tex(mask(w, h, draw), false);
  return new THREE.MeshPhysicalMaterial({
    color: ink,
    metalness: 1,
    roughness: 0.27,
    alphaMap: a,
    transparent: true,
    depthWrite: false,
    bumpMap: a,
    bumpScale: 1.5,
    emissive: new THREE.Color(ink),
    emissiveIntensity: 0.34,
    envMapIntensity: 1.5,
  });
}

export const plane = <M extends THREE.Material>(w: number, h: number, material: M, x = 0, y = 0, z = 0): THREE.Mesh<THREE.PlaneGeometry, M> => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  m.position.set(x, y, z);
  return m;
};
/** Light drawn on black and added to the scene. */
export const glow = (c: HTMLCanvasElement, power = 1): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({
    map: tex(c),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    color: new THREE.Color(power, power, power),
  });

// ---- light

/** Colour, power, position x y z, width, height. */
export type Panel = readonly [string, number, number, number, number, number, number];

/** A studio made of light panels. The caller owns the render target. */
export function studio(renderer: THREE.WebGLRenderer, panels: readonly Panel[], ambient = "#1a1714"): THREE.WebGLRenderTarget {
  const s = new THREE.Scene();
  s.background = new THREE.Color(ambient);
  const parts: { dispose(): void }[] = [];
  for (const [color, power, x, y, z, w, h] of panels) {
    const m = plane(w, h, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }), x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
    parts.push(m.geometry, m.material);
  }
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(s, 0.02);
  generator.dispose();
  for (const part of parts) part.dispose();
  return target;
}
export const GOLD_STUDIO: readonly Panel[] = [
  ["#fff3df", 9, -5, 6, 6, 5, 3], ["#ffffff", 5, 6, 2, 7, 1.2, 8], ["#ffdcae", 4, 0, -7, 5, 9, 1.4],
  ["#fff6ea", 7, -2, 9, 1, 8, 1], ["#ffe9cc", 3, -8, -1, 2, 1, 7], ["#ffffff", 10, 2.5, 3, 9, 0.5, 5],
];
export const WARM_STUDIO: readonly Panel[] = [
  ["#ffd9a0", 7, -5, 5, 6, 4, 2.4], ["#fff1d6", 9, 6, 2, 6, 0.8, 7], ["#ff9d4a", 4, 0, -7, 5, 9, 1.2], ["#fff6e6", 11, 2, 5, 8, 0.4, 4],
  ["#ffcf8a", 4, -8, -1, 2, 0.8, 7], ["#ffffff", 10, -2.5, 3, 9, 0.35, 3.4], ["#ffb765", 3, 7, -4, 4, 3, 1],
];

export type Daylight = Readonly<{ sun: THREE.DirectionalLight; sky: THREE.HemisphereLight }>;
export function daylight(scene: THREE.Scene, { power = 3.1, x = -4, y = 6, z = 8 } = {}): Daylight {
  const sun = new THREE.DirectionalLight("#fff1dc", power);
  sun.position.set(x, y, z);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.radius = 9;
  sun.shadow.blurSamples = 20;
  sun.shadow.bias = -0.0006;
  const sky = new THREE.HemisphereLight("#fffaf2", "#c9b8a4", 0.75);
  scene.add(sun, sky);
  return { sun, sky };
}

/** A soft point of light. */
export const softDot = (): HTMLCanvasElement =>
  radial(64, [[0, "#fff"], [0.18, "#ffffffb8"], [0.5, "#ffffff26"], [1, "#fff0"]]);
/** Out of focus lights: discs with a slightly brighter rim, as a lens draws them. */
export const bokehDot = (): HTMLCanvasElement =>
  radial(60, [[0, "#ffffff66"], [0.82, "#ffffff88"], [0.93, "#ffffffd0"], [1, "#fff0"]]);
const radial = (radius: number, stops: readonly (readonly [number, string])[]) =>
  canvas(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, radius);
    for (const [at, color] of stops) r.addColorStop(at, color);
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });

/** Many small lights that face the camera. `at(i)` places the i-th; what it returns comes back with its sprite. */
export function lightsCloud<T extends Readonly<{ p: readonly [number, number, number]; s: number }>>(
  scene: THREE.Scene,
  n: number,
  dot: () => HTMLCanvasElement,
  at: (i: number) => T,
  colors: readonly string[],
): { group: THREE.Group; all: (T & { m: THREE.Sprite })[] } {
  const group = new THREE.Group();
  const map = tex(dot());
  const all = Array.from({ length: n }, (_, i) => {
    const q = at(i);
    const m = new THREE.Sprite(
      new THREE.SpriteMaterial({ map, color: colors[i % colors.length], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    m.position.set(...q.p);
    m.scale.setScalar(q.s);
    group.add(m);
    return { m, ...q };
  });
  scene.add(group);
  return { group, all };
}

// ---- petals

/** Real petals: a curved, slightly cupped surface. */
export function petalShape(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(0.34, 0.42, 10, 16);
  const p = geo.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 0.17;
    // closer together at the two ends, which are round
    const y = Math.sin((p.getY(i) / 0.42) * Math.PI);
    const w = Math.sqrt(Math.max(0, 1 - y * y * 0.99)) * (0.72 + 0.28 * y);
    p.setXYZ(i, x * 0.17 * w, y * 0.21, 0.1 * x * x * w + 0.06 * y * y - 0.03 * Math.sin(y * 3));
  }
  geo.computeVertexNormals();
  return geo;
}

/** Petals that never stop falling, on the two sides. The returned function moves them. */
export function petals(scene: THREE.Scene, n: number, color: string, zMin: number, zMax: number, seed = 0): (time: number, size?: number) => void {
  const mat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.62, side: THREE.DoubleSide, sheen: 0.12, sheenColor: new THREE.Color("#ffffff") });
  const mesh = new THREE.InstancedMesh(petalShape(), mat, n);
  // The instances move: the bounds three.js keeps from the first frame would depend on what was drawn before.
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  scene.add(mesh);
  const o = new THREE.Object3D();
  return (time, size = 1) => {
    mesh.visible = size > 0;
    for (let i = 0; i < n; i++) {
      const q = i + seed;
      const speed = 0.42 + rnd(q) * 0.3;
      const k = ((time * speed) / 9 + rnd(q + 7)) % 1;
      const side = i % 2 ? 1 : -1;
      o.position.set(side * (0.95 + rnd(q + 2) * 1.5) + Math.sin(time * 0.7 + q) * 0.3, mix(5, -5, k), mix(zMin, zMax, rnd(q + 4)));
      o.rotation.set(time * (0.5 + rnd(i)) + i, time * 0.4 + i * 2, time * 0.6 + i * 3);
      o.scale.setScalar((0.75 + rnd(i + 11) * 0.6) * Math.max(size, 0.001));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}
