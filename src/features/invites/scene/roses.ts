import * as THREE from "three";
import { mix as mixed } from "../mix";
import { GOLD_STUDIO, clamp, daylight, ease, mix, noise, pane, petals, plane, rnd, seg, slowDevice, tiled, type SceneModule } from "./kit";
import { invitation, namesTag } from "./printed";
import { PRINT_INK } from "./text";

/** "Fioritura": a big rose opens and lets its petals go; a wreath of roses blooms around the text. */

/** Colour of a petal at the edge of the flower and near its heart. */
type Tone = readonly [string, string];
type Tint = Readonly<{
  back: string;
  page: string;
  tones: readonly [Tone, Tone, Tone, Tone];
  heart: string;
  gold: string;
  air: string;
}>;

/** Colours of the materials, one per palette 1-4 of `STYLES.fioritura`: chosen by eye under the light of the scene. */
export const ROSES_TINTS: readonly [Tint, Tint, Tint, Tint] = [
  { back: "#ecd9cf", page: "#f0d6ca", tones: [["#f6cfc2", "#d98c80"], ["#fff3ea", "#f1cdb6"], ["#e9a79c", "#b4545a"], ["#fbe3d6", "#e8a898"]], heart: "#6b2c24", gold: "#a05f3a", air: "#f3c9bd" },
  { back: "#eadbc8", page: "#f0dfcb", tones: [["#c93a0c", "#6e1602"], ["#fff0dc", "#eccba6"], ["#e8741c", "#a13a04"], ["#f0ae84", "#c9683a"]], heart: "#3a1206", gold: "#96551f", air: "#dd6a2c" },
  { back: "#cdd5c6", page: "#cbd4c3", tones: [["#fffdf6", "#e8e6c9"], ["#ffffff", "#eef0dc"], ["#fbf6e8", "#dcdcb4"], ["#ffffff", "#f3ead2"]], heart: "#8a8f55", gold: "#8a6322", air: "#ffffff" },
  { back: "#e0d9e6", page: "#ddd4e4", tones: [["#dccbe8", "#a283bd"], ["#fbf6fc", "#e2d3ea"], ["#a88bc4", "#6a4a8c"], ["#efe3f3", "#c5a9d6"]], heart: "#4a2f63", gold: "#80592a", air: "#dccbe8" },
];
const GREENS = ["#6d8064", "#8b9b7c", "#55694f", "#a9b396"] as const;

type PetalShape = Readonly<{ wide: number; belly: number; curl: number; cup: number; tint: readonly [number, number] }>;
const ROSE_PETAL: PetalShape = { wide: 0.62, belly: 0.22, curl: 0.17, cup: 0.42, tint: [0.8, 1.06] };
const LEAF: PetalShape = { wide: 0.3, belly: 0.1, curl: -0.1, cup: 0.5, tint: [0.8, 1] };

/** A petal that stands on its base: length along z, hollow towards the heart of the flower (-y). */
function petalGeometry({ wide, belly, curl, cup, tint }: PetalShape, across = 10, along = 14): THREE.PlaneGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, across, along);
  const p = geometry.getAttribute("position");
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2;
    // closer together at the free edge, which is round
    const s = 1 - (0.5 - p.getY(i)) ** 1.8;
    const w = wide * s ** 0.6 * Math.sqrt(Math.max(0, 1 - s ** 7)) + 0.05 * (1 - s);
    p.setXYZ(
      i,
      u * w,
      belly * Math.sin(Math.PI * s * 0.78) + curl * s ** 5 - cup * u * u * w + 0.03 * Math.sin(u * 6 + s * 4) * s * w,
      s - 0.16 * u * u * w * s,
    );
    const k = mix(tint[0], tint[1], Math.min(1, s * 1.25));
    colors.set([k, k * mix(0.93, 1, s), k * mix(0.9, 1, s)], i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Petals of the big rose. They leave closer together, slower and turning much less than the prototype's: light and
 * dark faces crossing in the same place made 6 flashes a second (`npm run check:flashes fioritura`, 2.5 at most).
 */
const HERO = 44;
/** Roses of the wreath, petals of each. */
const SEATS = 17;
const EACH = 24;
const LEAVES = 96;
const LEAF_TURNS = [1.75, -1.75, 0.5, -0.6, 2.3, -2.2] as const;

/** Where the roses of the wreath are: big in two opposite corners, small elsewhere. `at` = 0..1, order of blooming. */
const seats = Array.from({ length: SEATS }, (_, i) => {
  const a = (i / SEATS) * 6.2832 + 0.2 + (rnd(i) - 0.5) * 0.16;
  const heavy = 0.5 + 0.5 * Math.cos(2 * (a - 0.95));
  return {
    x: Math.cos(a) * (1.93 + rnd(i + 2) * 0.16),
    y: Math.sin(a) * (2.42 + rnd(i + 3) * 0.14),
    size: 0.34 + heavy * 0.2 + rnd(i + 4) * 0.07,
    a,
    tone: i % 4,
    at: Math.abs(((a / 6.2832 + 0.25) % 1) - 0.5) * 2,
  };
});

const TEXT_WIDTH = 2.62;

export const roses: SceneModule = {
  length: 9.5,
  readable: 5.5,
  poster: 8.6,
  exposure: 1,
  bloom: [0.12, 0.6, 0.94],
  build({ scene, content, lines, pen, own, studio }) {
    const look = ROSES_TINTS[content.palette - 1]!;
    const ink = PRINT_INK.fioritura[content.palette - 1]!;
    scene.background = new THREE.Color(look.back);
    scene.environment = studio(GOLD_STUDIO, "#8a6d5c");
    scene.environmentIntensity = 0.55;
    const { sun } = daylight(scene, { power: 2.7, x: -4.5, y: 5.5, z: 7 });
    const page = plane(
      18,
      24,
      new THREE.MeshStandardMaterial({ color: look.page, roughness: 0.95, bumpMap: tiled(noise(512, 512, 150, 210, 700), 5, 6), bumpScale: 0.5 }),
      0,
      0,
      -0.5,
    );
    page.receiveShadow = true;
    scene.add(page);

    const instances = (shape: PetalShape, roughness: number, n: number) => {
      const material = new THREE.MeshPhysicalMaterial({ color: "#ffffff", vertexColors: true, roughness, side: THREE.DoubleSide, envMapIntensity: 0.7 });
      const full = own(petalGeometry(shape));
      const simple = own(petalGeometry(shape, 6, 7));
      const mesh = new THREE.InstancedMesh(full, material, n);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { mesh, simplify: (yes: boolean) => void (mesh.geometry = yes ? simple : full) };
    };
    const flowers = instances(ROSE_PETAL, 0.6, HERO + SEATS * EACH);
    const leaves = instances(LEAF, 0.7, LEAVES);
    const tint = new THREE.Color();
    const deep = new THREE.Color();
    const paint = (i: number, tone: number, f: number) => {
      const [edge, core] = look.tones[tone]!;
      flowers.mesh.setColorAt(i, tint.set(edge).lerp(deep.set(core), (1 - f) ** 1.4));
    };
    for (let k = 0; k < HERO; k++) paint(k, 0, k / HERO);
    seats.forEach((q, i) => {
      for (let k = 0; k < EACH; k++) paint(HERO + i * EACH + k, q.tone, k / EACH);
    });
    for (let i = 0; i < LEAVES; i++) leaves.mesh.setColorAt(i, tint.set(GREENS[i % 4]!));

    const heart = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), new THREE.MeshStandardMaterial({ color: look.heart, roughness: 0.9 }));
    heart.position.set(0, 0.42, 0.5);
    scene.add(heart);

    const text = invitation(lines, pen, { width: TEXT_WIDTH, gold: look.gold, ink, visible: 0.6 });
    // a place on two lines goes down to the leaves of the wreath: a little smaller and higher
    const twoLines = lines.place.length > 32;
    text.group.position.set(0, twoLines ? 0.09 : 0, 0.1);
    text.group.scale.setScalar(twoLines ? 0.93 : 1);
    const tag = namesTag(lines.names, pen, 2.5, ink);
    // three lines and more would reach the lower edge
    tag.mesh.position.set(0, lines.names.length > 2 ? -1.25 : -1.42, 1.2);
    const glass = pane(2.62, 3.66, { tint: mixed(look.page, "#ffffff", 0.08), top: 0.74, low: 0.5, rim: 1, power: 1.16 }, 0.26);
    glass.group.position.set(0, 0, 0.06);
    scene.add(glass.group, text.group, tag.mesh);
    const air = petals(scene, 5, look.air, 1.2, 2.8, 9);
    const slow = slowDevice(scene);

    const flower = new THREE.Matrix4();
    const m = new THREE.Matrix4();
    const step = new THREE.Matrix4();
    const euler = new THREE.Euler();
    const place = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    /** The `k`-th of `n` petals of the rose at `flower`: `open` 0 is a bud, 1 is in full bloom; `gone` lets it go, `far` takes it and its shadow off the table. */
    const petal = (i: number, k: number, n: number, size: number, open: number, time: number, gone = 0, far = 0) => {
      const f = (k + 0.5) / n;
      const bloom = clamp(open * 1.55 - (1 - f) * 0.55);
      const around = k * 2.39996 + gone * (0.04 + rnd(k) * 0.275) * (rnd(k + 6) < 0.5 ? 1 : -1);
      const lean = mix(0.03 + f * 0.13, 0.16 + f ** 0.8 * 1.2, bloom) + Math.sin(time * 1.1 + k) * 0.014 * (0.3 + bloom) + gone * 0.5;
      const long = size * mix(0.62, 1, f ** 0.7) * mix(0.78, 1, bloom);
      const wide = size * mix(0.55, 1, f) * mix(0.72, 1, bloom);
      m.makeRotationZ(around);
      m.multiply(step.makeTranslation(0, size * (0.015 + f * 0.1) + gone * (4.2 + rnd(k + 3) * 2) + far * 4, gone * (0.6 + rnd(k + 5) * 1.8)));
      m.multiply(step.makeRotationX(-lean));
      if (gone) m.multiply(step.makeRotationZ(gone * (rnd(k + 8) - 0.5)));
      m.scale(scale.set(wide, long, long));
      flowers.mesh.setMatrixAt(i, m.premultiply(flower));
    };

    return (t, time, camera) => {
      flowers.simplify(slow());
      leaves.simplify(slow());
      heart.scale.setScalar(Math.max(0.0001, 1 - seg(t, 2.1, 3)));
      const wake = mix(0.1 + 0.03 * Math.sin(time * 1.2), 1, seg(t, 0.1, 2.5, ease.soft));
      flower.compose(
        place.set(0, 0.42, 0.55),
        turn.setFromEuler(euler.set(-0.2 + 0.2 * wake, 0.12 * Math.sin(time * 0.5), time * 0.05 + seg(t, 0, 4) * 0.9)),
        scale.set(1, 1, 1),
      );
      for (let k = 0; k < HERO; k++) {
        const late = (1 - k / HERO) * 0.18 + rnd(k + 2) * 0.22;
        petal(k, k, HERO, 1.12, wake, time, seg(t, 1.95 + late, 3.95 + late, ease.soft), seg(t, 3 + late, 5.6 + late, ease.soft));
      }
      seats.forEach((q, i) => {
        const start = 1.75 + q.at * 1.7;
        const open = seg(t, start, start + 1.9, ease.soft);
        const grow = seg(t, start - 0.35, start + 0.9, ease.out);
        flower.compose(
          place.set(q.x, q.y, 0.02 + (i % 3) * 0.15),
          turn.setFromEuler(
            euler.set(Math.sin(q.a) * -0.28 + Math.sin(time * 0.7 + i) * 0.03, Math.cos(q.a) * 0.28 + Math.cos(time * 0.6 + i) * 0.03, i + grow * 0.7),
          ),
          scale.setScalar(Math.max(grow, 0.0001)),
        );
        for (let k = 0; k < EACH; k++) petal(HERO + i * EACH + k, k, EACH, q.size * 1.12, 0.12 + open * 0.88, time);
      });
      for (let i = 0; i < LEAVES; i++) {
        const q = seats[i % SEATS]!;
        const start = 1.6 + q.at * 1.7 + rnd(i) * 0.5;
        const grow = seg(t, start, start + 1.3, ease.back);
        const side = LEAF_TURNS[Math.floor(i / SEATS) % 6]!;
        const dir = q.a + side + (rnd(i + 1) - 0.5) * 0.5 + Math.sin(time * 0.8 + i) * 0.03;
        m.makeRotationZ(dir - Math.PI / 2);
        m.setPosition(q.x + Math.cos(dir) * q.size * 0.35, q.y + Math.sin(dir) * q.size * 0.35, -0.36 + rnd(i + 2) * 0.14);
        m.multiply(step.makeRotationX(-1.36 + 0.5 * (1 - clamp(grow))));
        m.scale(scale.setScalar(Math.max(0.0001, grow * (0.5 + rnd(i + 4) * 0.34))));
        leaves.mesh.setMatrixAt(i, m);
      }
      flowers.mesh.instanceMatrix.needsUpdate = leaves.mesh.instanceMatrix.needsUpdate = true;
      tag.show(1 - seg(t, 0.1, 1.1));
      text.show(seg(t, 3.0, 5.4, ease.soft));
      // after the petals have gone: light over light would flicker (`npm run check:flashes fioritura`)
      glass.show(seg(t, 3.15, 4.4, ease.soft), slow());
      air(time, seg(t, 3.4, 4.6));
      sun.position.x = -4.5 + Math.sin(time * 0.4) * 0.9;
      camera.position.set(Math.sin(time * 0.3) * 0.14, Math.cos(time * 0.26) * 0.08, mix(7.2, 9.1, seg(t, 1.4, 4.4)));
      camera.lookAt(0, 0, 0);
    };
  },
};
