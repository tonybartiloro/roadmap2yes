import * as THREE from "three";
import { envelope, type EnvelopeLook, type EnvelopeTint } from "./envelope";
import { WARM_STUDIO, rnd, seg, type SceneModule } from "./kit";
import { CARD_VISIBLE, partyWords } from "./text";

/** "Nero e oro": the same envelope after sunset, and a breath of gold leaf that comes out with the card. */

type Tint = Pick<EnvelopeTint, "ground" | "table" | "paper" | "lining" | "card" | "ambient"> &
  Partial<Pick<EnvelopeLook, "liningInk" | "seal" | "labelInk" | "cardInk" | "edge">>;

/** Colours of the materials, one per palette 1-5 of `STYLES["nero-oro"]`: chosen by eye under the light of the scene. */
export const NOIR_TINTS: readonly [Tint, Tint, Tint, Tint, Tint] = [
  { ground: "#0b0908", table: "#14100e", paper: "#1b1715", lining: "#120d0a", card: "#14100e", ambient: "#2a1d10" },
  { ground: "#12040a", table: "#1c070d", paper: "#430a18", lining: "#25050c", card: "#38081a", ambient: "#2a1410" },
  { ground: "#050a16", table: "#0a1222", paper: "#10244a", lining: "#091530", card: "#0d1d3d", ambient: "#1d1d26" },
  { ground: "#030d0a", table: "#071511", paper: "#0a3a2d", lining: "#05231b", card: "#083025", ambient: "#1c2218" },
  {
    ground: "#140502", table: "#210a03", paper: "#74200a", lining: "#360d02", card: "#5a1604", ambient: "#30170b",
    liningInk: "#f0a562", seal: "#e07a2c", labelInk: "#f5b070", cardInk: "#f8b678", edge: "#e8863c",
  },
];

/**
 * Light that comes out of the envelope: one slow swell, never a flash. The prototype had 9: on a tall phone, with the
 * gold that flies in front, that was 3 flashes a second. With 6 it is 2 (`npm run check:flashes nero-oro`).
 */
export const keyLight = (t: number): number => 6 * Math.exp(-(((t - 2.2) / 0.9) ** 2)) + 1.6;

const FLAKES = 300;
/** Already on the table, few and scattered. */
const RESTING = 70;
/** From this one on they never quite stop falling. */
const FALLING = 235;

/** Flakes of gold leaf, thin and irregular. They shine when they turn. */
function goldLeaf(scene: THREE.Scene, n: number): THREE.InstancedMesh {
  const s = new THREE.Shape();
  const outline = [[0, 0.5], [0.42, 0.28], [0.5, -0.18], [0.12, -0.5], [-0.38, -0.36], [-0.5, 0.12]] as const;
  outline.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const m = new THREE.InstancedMesh(
    new THREE.ShapeGeometry(s),
    new THREE.MeshPhysicalMaterial({
      color: "#f2c879",
      metalness: 1,
      roughness: 0.3,
      emissive: new THREE.Color("#c98a35"),
      emissiveIntensity: 0.28,
      side: THREE.DoubleSide,
      envMapIntensity: 1.9,
    }),
    n,
  );
  m.frustumCulled = false;
  scene.add(m);
  return m;
}

function goldAir(scene: THREE.Scene): (t: number, time: number) => void {
  const m = goldLeaf(scene, FLAKES);
  const o = new THREE.Object3D();
  const key = new THREE.PointLight("#ffb765", 0, 14, 1.4);
  key.position.set(0, 1.2, 1.6);
  scene.add(key);
  return (t, time) => {
    for (let i = 0; i < FLAKES; i++) {
      const q = t - 1.35 - rnd(i) * 0.9;
      let size = 0.035 + rnd(i + 3) ** 2 * 0.12;
      if (i < RESTING) {
        const x = (rnd(i + 11) - 0.5) * 5.6;
        const y = (rnd(i + 12) - 0.5) * 7.4;
        const onEnvelope = Math.abs(x) < 1.75 && y > -1.35 && y < 1.15;
        o.position.set(x, onEnvelope ? y + (y > -0.1 ? 1.5 : -1.5) : y, 0.03);
        o.rotation.set(0.1 * Math.sin(i), 0.1 * Math.cos(i), i);
        size *= 0.8;
      } else if (i >= FALLING && t > 4.2) {
        const k = (time * (0.05 + rnd(i) * 0.05) + rnd(i + 6)) % 1;
        const side = i % 2 ? 1 : -1;
        o.position.set(side * (1.25 + rnd(i + 7) * 1.5) + Math.sin(time * 0.8 + i) * 0.2, 4.6 - k * 9.2, 1 + rnd(i + 8) * 2);
        o.rotation.set(time * (0.8 + rnd(i)) + i, time * 0.9 + i * 2, i);
        size = (0.05 + rnd(i + 3) * 0.08) * seg(t, 4.2, 5.4);
      } else if (q > 0) {
        // the envelope opens and a breath of gold comes out with the card
        const a = 0.35 + rnd(i + 1) * 2.45;
        const v = 1.5 + rnd(i + 2) * 3.4;
        const slow = 1 - Math.exp(-q * 1.25);
        o.position.set(
          Math.cos(a) * v * slow * 0.95 + Math.sin(q * 1.7 + i) * 0.16,
          0.9 + Math.sin(a) * v * slow * 0.9 - 0.17 * q * q,
          0.5 + rnd(i + 4) * 2.9 * slow,
        );
        o.rotation.set(q * (1.4 + rnd(i) * 3) + i, q * (1 + rnd(i + 5) * 2.4), i * 2 + q);
        if (o.position.y < -4.6) size = 0;
      } else {
        size = 0;
      }
      o.scale.setScalar(Math.max(size, 0.0001));
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    key.intensity = keyLight(t);
    key.position.x = Math.sin(time * 0.5) * 1.2;
  };
}

export const noir: SceneModule = {
  length: 9.5,
  readable: 5.8,
  poster: 8.6,
  exposure: 1.12,
  bloom: [0.3, 0.55, 0.82],
  build: (ctx) =>
    envelope(ctx, {
      night: true,
      fans: true,
      studio: WARM_STUDIO,
      env: 1.15,
      sun: 2.7,
      tableRough: 0.7,
      paperRough: 0.62,
      liningInk: "#e8bd74",
      seal: "#e0ab5b",
      sealMetal: true,
      labelInk: "#e9bd72",
      cardInk: "#ecc079",
      edge: "#d9a552",
      ...NOIR_TINTS[ctx.content.palette - 1]!,
      words: (g, w, h) => partyWords(g, w, h, ctx.lines, ctx.pen, { frame: true, visible: CARD_VISIBLE }),
      air: goldAir,
    }),
};
