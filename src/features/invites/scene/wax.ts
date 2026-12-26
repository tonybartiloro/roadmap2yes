import * as THREE from "three";
import { envelope, type EnvelopeTint, type Span } from "./envelope";
import { clamp, ease, petalShape, petals, rnd, seg, type SceneModule } from "./kit";
import { PRINT_INK, weddingWords } from "./text";

/** "Ceralacca": the envelope closed with sealing wax, on linen, among petals. */

type Seven = readonly [string, string, string, string, string, string, string];
type Tint = Pick<EnvelopeTint, "ground" | "table" | "lining" | "seal" | "sealMetal"> &
  Readonly<{ liningInk?: string; petals: Seven }>;

/** Colours of the materials, one per palette 1-5 of `STYLES.ceralacca`: chosen by eye under the light of the scene. */
export const WAX_TINTS: readonly [Tint, Tint, Tint, Tint, Tint] = [
  { ground: "#6f7f78", table: "#7d8f88", lining: "#430a16", seal: "#7d000e", petals: ["#5c0410", "#fff5ef", "#700715", "#fffaf6", "#430209", "#f0c9c4", "#7c0a1a"] },
  { ground: "#b38c82", table: "#c0988d", lining: "#3a0712", seal: "#4a0410", petals: ["#d98f8a", "#fff3ee", "#3f030c", "#f6d6cf", "#e7aaa4", "#fffaf6", "#5c0410"] },
  { ground: "#73899a", table: "#7f97a9", lining: "#0d1c38", seal: "#0e2350", petals: ["#fffaf6", "#8ba7c4", "#f2f4f7", "#34527f", "#ffffff", "#bccddd", "#142b57"] },
  { ground: "#a89a80", table: "#b7a88d", lining: "#7a5a26", liningInk: "#f7e3b8", seal: "#c8923f", sealMetal: true, petals: ["#fff8ee", "#ecd9b5", "#fffdf8", "#dcbf8c", "#fff3e2", "#f5e6cb", "#ffffff"] },
  { ground: "#b0683f", table: "#bd7850", lining: "#5e1402", seal: "#a62d02", petals: ["#c93a0c", "#fff0dc", "#e8741c", "#fff7ec", "#6e1602", "#f0ae84", "#a62d02"] },
];

/**
 * White envelope, dark lining and white card cross the same spot: with the prototype's times (3.35-5 and 3.5-5.5)
 * that was 3.5 flashes a second. The envelope leaves a little earlier and the card turns a little slower: 2
 * (`npm run check:flashes ceralacca`).
 */
const LEAVE: Span = [3.1, 4.6];
const TURN: Span = [3.5, 5.8];

type Petal = { x: number; y: number; z: number; angle: number; size: number; wind: number; top: boolean; lean: number };
const onEnvelope = (x: number, y: number) => Math.abs(x) < 1.72 && y > -1.3 && y < 1.12;

/** Two loose drifts, upper right and lower left, thinning out towards the middle; never over seal and names. */
function layPetals(n: number): Petal[] {
  const list = Array.from({ length: n }, (_, i): Petal => {
    const drift = i % 5 < 2 ? 1 : i % 5 < 4 ? -1 : 0;
    const a = rnd(i + 1) * 6.283;
    const far = Math.sqrt(rnd(i + 2));
    let x = drift * 1.35 + Math.cos(a) * far * 1.5;
    let y = drift * 2.05 + Math.sin(a) * far * 0.95;
    if (!drift) {
      x = (rnd(i + 3) - 0.5) * 5;
      y = (rnd(i + 4) - 0.5) * 6.4;
    }
    if (onEnvelope(x, y) && (Math.abs(x) < 1.05 || i % 3)) y += y > -0.1 ? 1.5 : -1.45;
    const top = onEnvelope(x, y);
    return { x, y, z: top ? 0.24 : 0.045 + rnd(i + 5) * 0.05, angle: rnd(i + 6) * 6.283, size: 0.7 + rnd(i + 7) * 0.75, wind: rnd(i + 8), top, lean: 0 };
  });
  // they push each other apart until none covers another
  for (let pass = 0; pass < 60; pass++)
    list.forEach((p, i) => {
      for (const q of list.slice(i + 1)) {
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const need = 0.31 * (p.size + q.size) * 0.62;
        if (d >= need) continue;
        const m = ((need - d) / d) * 0.35;
        p.x -= dx * m;
        p.y -= dy * m;
        q.x += dx * m;
        q.y += dy * m;
      }
    });
  list.forEach((p, i) => {
    p.z += (i % 6) * 0.045;
    // next to the envelope they lean on it, and settle on the table once it is gone
    p.lean = Math.abs(p.x) < 2.15 && p.y > -1.85 && p.y < 1.75 ? 0.3 : 0;
  });
  return list;
}

/** Petals already on the table when the invitation arrives. A breath moves them. */
function scatter(scene: THREE.Scene, n: number, tones: Seven): (t: number, time: number, fallen: number) => void {
  const mesh = new THREE.InstancedMesh(
    petalShape(),
    new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.62, side: THREE.DoubleSide, envMapIntensity: 0.7 }),
    n,
  );
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const list = layPetals(n);
  const tint = new THREE.Color();
  list.forEach((_, i) => mesh.setColorAt(i, tint.set(tones[i % 7]!)));
  scene.add(mesh);
  const o = new THREE.Object3D();
  return (t, time, fallen) => {
    const wind = seg(t, 0.9, 3.4, ease.soft);
    const leave = seg(t, ...LEAVE);
    list.forEach((q, i) => {
      const lift = Math.sin(Math.PI * clamp((t - 0.9 - q.wind * 0.6) / 1.9)) * (0.12 + q.wind * 0.5);
      o.position.set(
        q.x + wind * (0.12 + q.wind * 0.35) * Math.sign(q.x || 1),
        q.y - (q.top ? fallen : 0) + wind * (q.wind - 0.4) * 0.3,
        q.z + q.lean * (q.top ? 1 : 1 - leave) + Math.max(0, lift),
      );
      o.rotation.set(
        0.12 * Math.sin(i) + lift * 1.6,
        0.14 * Math.cos(i * 2) + lift * 1.1 + Math.sin(time * 0.9 + i) * 0.03,
        q.angle + wind * (q.wind - 0.5) * 1.6,
      );
      o.scale.setScalar(q.size);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
}

export const wax: SceneModule = {
  length: 9.5,
  readable: 5.8,
  poster: 8.6,
  exposure: 1.02,
  bloom: [0.16, 0.5, 0.92],
  build(ctx) {
    const { petals: tones, ...tint } = WAX_TINTS[ctx.content.palette - 1]!;
    return envelope(ctx, {
      liningInk: "#e2b878",
      ambient: "#7a603c",
      env: 0.55,
      sun: 3.1,
      tableRough: 0.95,
      paper: "#f4ecdf",
      paperRough: 0.86,
      labelInk: "#5b3a17",
      card: "#fbf6ec",
      cardInk: "#8a5a1e",
      glass: 0.74,
      rim: 0.95,
      leave: LEAVE,
      turn: TURN,
      ...tint,
      words: (g, w, h) => weddingWords(g, w, h, ctx.lines, ctx.pen, { part: "foil" }),
      print: {
        draw: (g, w, h) => weddingWords(g, w, h, ctx.lines, ctx.pen, { part: "ink" }),
        ink: PRINT_INK.ceralacca[ctx.content.palette - 1]!,
        glow: 0.09,
      },
      air(scene) {
        const table = scatter(scene, 34, tones);
        const falling = [
          petals(scene, 3, tones[1], 0.9, 3, 3),
          petals(scene, 4, tones[0], 0.9, 3, 21),
          petals(scene, 1, tones[5], 0.9, 3, 47),
        ];
        return (t, time, fallen) => {
          table(t, time, fallen);
          for (const fall of falling) fall(time);
        };
      },
    });
  },
};
