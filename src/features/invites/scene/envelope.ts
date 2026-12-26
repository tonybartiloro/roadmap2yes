import * as THREE from "three";
import {
  GOLD_STUDIO,
  blurred,
  canvas,
  CORNER,
  clamp,
  daylight,
  ease,
  foil,
  frost,
  inked,
  mask,
  milk,
  mix,
  noise,
  plane,
  rnd,
  seg,
  slowDevice,
  tex,
  tiled,
  type Draw,
  type Panel,
  type SceneContext,
  type SceneUpdate,
} from "./kit";
import { namesStrip, type Ctx, type Pen } from "./text";

/**
 * The sealed envelope that opens and lets the card out: the stage of Ceralacca and of Nero e oro, which differ in
 * colours, words and in what moves in the air.
 */

/** The colours that change with the palette. */
export type EnvelopeTint = Readonly<{
  ground: string;
  table: string;
  lining: string;
  seal: string;
  sealMetal?: boolean;
  liningInk: string;
  paper: string;
  card: string;
  ambient: string;
}>;

export type Span = readonly [from: number, to: number];

export type EnvelopeLook = EnvelopeTint &
  Readonly<{
    night?: boolean;
    /** Lining with deco fans instead of sprigs. */
    fans?: boolean;
    studio?: readonly Panel[];
    env: number;
    sun: number;
    tableRough: number;
    paperRough: number;
    labelInk: string;
    cardInk: string;
    /** The card is a sheet of glass: how much of the colour of `card` is in it, and the light on its edge. */
    glass: number;
    rim: number;
    /** Gilded part of the card. */
    words: Draw;
    /** Printed part of the card, its ink, and the glow of the paper around it (see `inked`). */
    print?: Readonly<{ draw: Draw; ink: string; glow: number }>;
    /** Seconds: the envelope goes away, the card turns to show its front. Default: the prototype's. */
    leave?: Span;
    turn?: Span;
    /** Petals, gold leaf: added to the scene, moved by the returned function. */
    /** `fallen` = how far down the envelope has gone: what lies on it goes with it. */
    air: (scene: THREE.Scene) => (t: number, time: number, fallen: number) => void;
  }>;

const W = 3.3;
const H = 2.3;
const FLAP = 1.42;
const CARD_W = 2.08;
const CARD_H = 3.0;
/** Pixels per unit of the label with the names. */
const LABEL_PX = 500;
const LABEL = { w: 2.9, h: 0.62, y: -0.78 };

/** Camera distance with the card open, and height of the open envelope over its centre with its shadow. */
const OPEN_Z = 8.9;
const ENVELOPE_TOP = H / 2 + FLAP + 0.35;
/** How far the envelope goes to be out of the frame: the prototype's way, longer on a tall screen that sees more table. */
export const wayOut = (fov: number): number =>
  Math.max(6.4, Math.tan((fov * Math.PI) / 360) * OPEN_Z + ENVELOPE_TOP);

type Point = readonly [number, number];

/** A sheet of paper with rounded corners and a little thickness. */
function sheet(points: readonly Point[], round: readonly number[]): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => {
    const [px, py] = points[(i + points.length - 1) % points.length]!;
    const [nx, ny] = points[(i + 1) % points.length]!;
    const r = round[i] || 0.02;
    const a = Math.hypot(px - x, py - y);
    const b = Math.hypot(nx - x, ny - y);
    const from: Point = [x + ((px - x) / a) * r, y + ((py - y) / a) * r];
    const to: Point = [x + ((nx - x) / b) * r, y + ((ny - y) / b) * r];
    if (i) s.lineTo(...from);
    else s.moveTo(...from);
    s.quadraticCurveTo(x, y, ...to);
  });
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.012,
    bevelEnabled: true,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    bevelSegments: 2,
    curveSegments: 20,
  });
}

function sprig(g: Ctx, x: number, y: number, angle: number, scale: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(scale, scale);
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(8, -46, 0, -96);
  g.stroke();
  for (let i = 0; i < 6; i++)
    for (const side of [-1, 1]) {
      g.save();
      g.translate(3.6 * Math.sin((i / 6) * 3.1), -14 - i * 14);
      g.rotate(side * (0.95 - i * 0.08));
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(5, -7, 5, -19, 0, -27 + i * 1.5);
      g.bezierCurveTo(-5, -19, -5, -7, 0, 0);
      g.fill();
      g.restore();
    }
  g.restore();
}

const sprigs: Draw = (g) => {
  for (let y = -1; y < 9; y++)
    for (let x = -1; x < 14; x++)
      sprig(g, x * 104 + (y % 2 ? 52 : 0), y * 118 + 100, (rnd(x * 7 + y) - 0.5) * 0.7, 0.86);
};
/** Deco fans, row over row. */
const fans: Draw = (g) => {
  const R = 82;
  for (let y = 0; y < 16; y++)
    for (let x = -1; x < 10; x++)
      for (const k of [1, 0.78, 0.56, 0.34]) {
        g.lineWidth = k === 1 ? 5 : 2.6;
        g.beginPath();
        g.arc(x * R * 2 + (y % 2 ? R : 0), y * R * 0.98 + R, R * k, Math.PI * 1.17, Math.PI * 1.83);
        g.stroke();
      }
};

/** Wax: a disc pressed by a seal. The relief is a height map, so the light works on it like on the real thing. */
function waxSeal(color: string, metal: boolean, mark: string, pen: Pen): THREE.Mesh {
  const S = 512;
  const relief = canvas(S, S, (g) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, S, S);
    const blob = (radius: number, wobble: number) => {
      g.beginPath();
      for (let a = 0; a <= 6.29; a += 0.04) {
        const q = radius + wobble * (Math.sin(a * 3 + 1) * 0.5 + Math.sin(a * 5 + 2) * 0.32 + Math.sin(a * 8) * 0.18);
        g.lineTo(S / 2 + Math.cos(a) * q, S / 2 + Math.sin(a) * q);
      }
      g.fill();
    };
    const disc = (radius: number) => {
      g.beginPath();
      g.arc(S / 2, S / 2, radius, 0, 7);
    };
    g.fillStyle = "#c8c8c8";
    blurred(g, 9, "#c8c8c8", () => blob(214, 22));
    g.lineWidth = 20;
    g.strokeStyle = "#fff";
    blurred(g, 5, "#fff", () => {
      disc(164);
      g.stroke();
    });
    g.fillStyle = "#6f6f6f";
    blurred(g, 5, "#6f6f6f", () => {
      disc(150);
      g.fill();
    });
    g.fillStyle = g.strokeStyle = "#dedede";
    g.lineWidth = 3;
    g.textAlign = "center";
    blurred(g, 1.6, "#dedede", () => {
      disc(134);
      g.stroke();
    });
    blurred(g, 1.6, "#dedede", () => pen.line(g, mark, S / 2 - 6, S / 2 + 46, 150, "italic", 244));
  });
  const { data } = relief.getContext("2d")!.getImageData(0, 0, S, S);
  const at = (u: number, v: number) =>
    data[(Math.round((1 - v) * (S - 1)) * S + Math.round(u * (S - 1))) * 4]! / 255;
  const geo = new THREE.PlaneGeometry(0.86, 0.86, 220, 220);
  const p = geo.getAttribute("position");
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < p.count; i++) p.setZ(i, at(uv.getX(i), uv.getY(i)) * 0.085);
  const index = geo.getIndex()!;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (face.every((q) => p.getZ(q) > 0.016)) kept.push(...face);
  }
  geo.setIndex(kept);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(
    geo,
    new THREE.MeshPhysicalMaterial(
      metal
        ? { color, metalness: 1, roughness: 0.3, envMapIntensity: 1.2 }
        : { color, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.3, envMapIntensity: 0.45 },
    ),
  );
  m.castShadow = true;
  return m;
}

/** Side of a crossing in the 1024 of the cloth. */
const THREAD = 8;

function tableTop(look: EnvelopeLook): THREE.Mesh {
  const linen = canvas(1024, 1024, (g, w, h) => {
    g.fillStyle = "#808080";
    g.fillRect(0, 0, w, h);
    // threads one over and one under, wide enough to be seen as cloth: thinner ones turn into the lines of a screen
    for (let y = 0; y < h; y += THREAD)
      for (let x = 0; x < w; x += THREAD) {
        const across = (x + y) % (2 * THREAD) === 0;
        const k = 0.5 + rnd((across ? y : x + 7) + 0.5) * 0.5;
        const shade = across ? g.createLinearGradient(0, y, 0, y + THREAD) : g.createLinearGradient(x, 0, x + THREAD, 0);
        shade.addColorStop(0, `rgba(0,0,0,${0.34 * k})`);
        shade.addColorStop(0.5, `rgba(255,255,255,${0.34 * k})`);
        shade.addColorStop(1, `rgba(0,0,0,${0.34 * k})`);
        g.fillStyle = shade;
        g.fillRect(x, y, THREAD, THREAD);
      }
  });
  const table = plane(
    16,
    20,
    new THREE.MeshStandardMaterial({
      color: look.table,
      roughness: look.tableRough,
      bumpMap: tiled(linen, 3),
      bumpScale: look.night ? 0.35 : 1.6,
    }),
  );
  table.receiveShadow = true;
  return table;
}

export function envelope({ scene, lines, pen, studio }: SceneContext, look: EnvelopeLook): SceneUpdate {
  scene.background = new THREE.Color(look.ground);
  scene.environment = studio(look.studio ?? GOLD_STUDIO, look.ambient);
  scene.environmentIntensity = look.env;
  const { sun, sky } = daylight(scene, { power: look.sun });
  if (look.night) sky.intensity = 0.35;
  scene.add(tableTop(look));

  const paper = new THREE.MeshPhysicalMaterial({
    color: look.paper,
    roughness: look.paperRough,
    bumpMap: tiled(noise(512, 512, 150, 255, 1500)),
    bumpScale: 0.7,
    side: THREE.DoubleSide,
    envMapIntensity: 0.6,
  });
  const part = (geo: THREE.BufferGeometry, z: number) => {
    const m = new THREE.Mesh(geo, paper);
    m.position.z = z;
    m.castShadow = m.receiveShadow = true;
    return m;
  };

  // back, lining, side flaps, bottom flap
  const env = new THREE.Group();
  scene.add(env);
  const lining = foil(1320, 920, look.lining, look.liningInk, look.fans ? fans : sprigs, { rough: 0.3 });
  const inside = plane(W - 0.08, H - 0.08, lining, 0, 0, 0.046);
  inside.receiveShadow = true;
  env.add(
    part(sheet([[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]], []), 0.02),
    inside,
    part(sheet([[-W / 2, -H / 2], [0.1, -0.02], [-W / 2, H / 2]], [0.03, 0.2, 0.03]), 0.112),
    part(sheet([[W / 2, -H / 2], [W / 2, H / 2], [-0.1, -0.02]], [0.03, 0.03, 0.2]), 0.128),
    part(sheet([[-W / 2, -H / 2], [W / 2, -H / 2], [0, 0.16]], [0.03, 0.03, 0.3]), 0.146),
  );

  // the flap that opens, lined inside, with the seal
  const flap = new THREE.Group();
  flap.position.set(0, H / 2, 0.168);
  flap.add(part(sheet([[-W / 2, 0], [0, -FLAP], [W / 2, 0]], [0.03, 0.34, 0.03]), 0));
  const inner = new THREE.Shape();
  inner.moveTo(-W / 2 + 0.12, -0.03);
  inner.lineTo(-0.2, -FLAP + 0.33);
  inner.quadraticCurveTo(0, -FLAP + 0.16, 0.2, -FLAP + 0.33);
  inner.lineTo(W / 2 - 0.12, -0.03);
  const innerGeo = new THREE.ShapeGeometry(inner, 20);
  const uv = innerGeo.getAttribute("uv");
  const pos = innerGeo.getAttribute("position");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / W + 0.5, -pos.getY(i) / H);
  const backSide = lining.clone();
  backSide.side = THREE.BackSide;
  const liner = new THREE.Mesh(innerGeo, backSide);
  liner.position.z = -0.008;
  flap.add(liner);
  const seal = waxSeal(look.seal, look.sealMetal ?? false, lines.mark, pen);
  seal.position.set(0, -FLAP + 0.24, 0.02);
  seal.rotation.z = -0.12;
  flap.add(seal);
  env.add(flap);

  // names on the envelope: the one-line position is the prototype's, more lines grow around it
  const names: Draw = (g, w, h) =>
    namesStrip(g, lines.names, pen, {
      x: w / 2,
      y: h / 2 + (LABEL.y + 0.8872) * LABEL_PX,
      size: 104,
      maxWidth: w * 0.94,
      maxHeight: h * 0.92,
    });
  const labelW = LABEL.w * LABEL_PX;
  const labelH = LABEL.h * LABEL_PX;
  const labelFoil = foil(labelW, labelH, look.labelInk, look.labelInk, names, { rough: look.night ? 0.24 : 0.4 });
  labelFoil.transparent = true;
  labelFoil.alphaMap = tex(mask(labelW, labelH, names), false);
  env.add(plane(LABEL.w, LABEL.h, labelFoil, 0, LABEL.y, 0.172));

  // the card
  const card = new THREE.Group();
  const front = plane(
    CARD_W,
    CARD_H,
    foil(1248, 1800, look.card, look.cardInk, look.words, { rough: 0.24, bump: 2.2, glass: look.glass }),
    0,
    0,
    0.013,
  );
  const back = plane(
    CARD_W,
    CARD_H,
    foil(832, 1200, look.card, look.cardInk, (g, w, h) => {
      g.save();
      g.translate(w / 2, h / 2);
      g.rotate(Math.PI / 2);
      pen.line(g, [...lines.mark].join(" "), 0, 40, 130, "lightItalic", 340);
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(0, 0, 210, 210, 0, 0, 7);
      g.stroke();
      g.restore();
    }, { glass: look.glass }),
    0,
    0,
    -0.013,
  );
  back.rotation.y = Math.PI;
  // a little smaller than the two faces: their edge is the round one, softened
  const [x, y, round] = [CARD_W / 2 - 0.01, CARD_H / 2 - 0.01, CARD_W * CORNER * 1.7];
  const core = new THREE.Mesh(sheet([[-x, -y], [x, -y], [x, y], [-x, y]], [round, round, round, round]), frost(0.36));
  core.position.z = -0.006;
  core.material.depthWrite = true; // the card is thick: what flies behind it is hidden
  core.castShadow = front.castShadow = back.castShadow = true;
  front.receiveShadow = back.receiveShadow = true;
  const light = () => milk(CARD_W, CARD_H, { tint: "#ffffff", top: 0, low: 0, rim: look.rim, edge: look.night ? look.cardInk : "#ffffff" });
  const shine = plane(CARD_W, CARD_H, light(), 0, 0, 0.014);
  const shineBack = plane(CARD_W, CARD_H, light(), 0, 0, -0.014);
  shineBack.rotation.y = Math.PI;
  card.add(core, front, back, shine, shineBack);
  if (look.print) card.add(plane(CARD_W, CARD_H, inked(1248, 1800, look.print.draw, look.print.ink, look.print.glow), 0, 0, 0.016));
  scene.add(card);
  const air = look.air(scene);
  const slow = slowDevice(scene);
  const [leaveFrom, leaveTo] = look.leave ?? [3.35, 5];
  const [turnFrom, turnTo] = look.turn ?? [3.5, 5.5];

  return (t, time, camera) => {
    const open = seg(t, 0.55, 2.3);
    const slide = seg(t, 1.95, 3.5);
    const leave = seg(t, leaveFrom, leaveTo);
    const turn = seg(t, turnFrom, turnTo);
    const settled = seg(t, 5, 6.2);
    const breath = Math.sin(time * 0.8) * 0.5 + 0.5;
    seal.scale.setScalar(1 - 0.05 * Math.sin(Math.PI * clamp(t / 0.5)));
    flap.rotation.x = -Math.PI * 0.985 * open;
    flap.position.z = mix(0.168, 0.03, seg(t, 1.7, 2.3));
    const fallen = leave * wayOut(camera.fov);
    env.position.set(0, -0.1 - fallen, 0);
    env.rotation.z = -0.035 + leave * -0.16;
    card.position.set(0, mix(-0.1 + slide * 2.45, 0.02, turn), mix(0.08, 2.5, turn) + Math.sin(Math.PI * turn) * 0.9);
    card.rotation.set(
      Math.sin(t * 0.9) * 0.07 * settled,
      Math.PI * (1 - turn) + Math.sin(t * 1.05 + 0.6) * 0.13 * settled,
      (Math.PI / 2) * (1 - turn) - 0.035 * (1 - slide),
    );
    card.visible = t > 0.5;
    core.visible = !slow();
    sun.position.x = -4 + breath * 0.8 + seg(t, 5, 9, ease.soft) * 3;
    air(t, time, fallen);
    camera.position.set(Math.sin(time * 0.25) * 0.16, mix(-0.9, 0, turn), mix(8.6, OPEN_Z, turn));
    camera.lookAt(0, 0.05, 0);
  };
}
