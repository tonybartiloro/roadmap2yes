import * as THREE from "three";
import { mix as mixed } from "../public/tones";
import type { InviteContent } from "@/domain/invites";
import { GOLD_STUDIO, canvas, clamp, daylight, ease, glow, mix, pane, plane, seg, slowDevice, tex, type Panel, type SceneModule } from "./kit";
import { invitation, namesTag } from "./printed";
import { PRINT_INK, italianaCovers, type InviteLines, type Pen } from "./text";

/** "Fedi": two engraved rings chase each other on moving silk until one goes through the other. */

type Tint = Readonly<{
  back: string;
  silk: string;
  sheen: string;
  gold: string;
  light?: boolean;
}>;

/** Colours of the materials, one per palette 1-5 of `STYLES.fedi`: chosen by eye under the light of the scene. */
export const RINGS_TINTS: readonly [Tint, Tint, Tint, Tint, Tint] = [
  { back: "#e9dfd1", silk: "#e2d3bd", sheen: "#fff6ea", gold: "#92601f" },
  { back: "#e8cdc5", silk: "#dfb3a8", sheen: "#ffe9e2", gold: "#8d4f32" },
  { back: "#b9c4b2", silk: "#98a98f", sheen: "#eef5e6", gold: "#5f4413" },
  { back: "#13203c", silk: "#13264d", sheen: "#6f8fd0", gold: "#f0c678", light: true },
  { back: "#8a2c0a", silk: "#a03c10", sheen: "#ffa566", gold: "#ffca8c", light: true },
];

/** The gold studio, with dark panels for the edges of the metal and a thin bright one that runs along it. */
const PANELS: readonly Panel[] = [
  ...GOLD_STUDIO,
  ["#2a1c10", 1, 0, 2, 9, 5, 1.2],
  ["#ffffff", 14, -6, -2, 6, 0.4, 5],
  ["#3a2614", 1, 7, -5, 3, 4, 2],
];

/** Moment when the rings meet, on the clock of the scene: the silk moves and the light glints. */
const MEET = 2.5;
/**
 * The chase is longer than the prototype's (4 s, not 2.5) and what follows comes 1.5 s later. Bright metal turning
 * over fast made 10 flashes a second: here the rings run around each other without turning over, a little less glossy
 * and with lighter shadows while they move (`motion`), then turn together slowly. See `npm run check:flashes fedi`.
 */
const CHASE = 4;
export const sceneClock = (t: number): number => (t <= 0 ? t : t < CHASE ? (t * MEET) / CHASE : t - CHASE + MEET);
/** 1 while the rings move fast, 0 when they rest. */
export const motion = (t: number): number => seg(t, 0, 0.5, ease.soft) * (1 - seg(t, 4.8, 6, ease.soft));
/** Roughness and brightness of the metal in motion: on dark silk bright metal stands out more, and gives way more. */
const BLUR = { onLight: { rough: 0.3, shine: 1 }, onDark: { rough: 0.24, shine: 0.55 } } as const;
/** Strength of the shadows in motion. */
const MOVING_SHADOW = 0.3;

// ---- silk

/** Silk on a grid `nx` x `ny`. `move` is a pure function of time. */
function silkGrid(nx: number, ny: number) {
  const geometry = new THREE.PlaneGeometry(9, 12, nx, ny);
  const p = geometry.getAttribute("position");
  // what does not depend on time, once
  const points = Array.from({ length: p.count }, (_, i) => {
    const x = p.getX(i);
    const y = p.getY(i);
    return {
      x,
      y,
      d: Math.hypot(x, y - 0.4),
      /** 0 under the text, where the silk lies flat; 1 at the edges. */
      far: clamp((Math.hypot(x / 2.1, y / 2.7) - 0.45) * 1.1),
    };
  });
  const move = (t: number, time: number) => {
    const settled = seg(t, 2, 4.4);
    const knock = clamp((t - (MEET - 0.05)) / 2.4);
    const front = knock * 6;
    points.forEach(({ x, y, d, far }, i) => {
      const amp = mix(0.62, mix(0.07, 0.74, far), settled);
      const q = x * 1.25 + y * 0.8 + Math.sin(y * 0.7 + time * 0.25) * 1.2 + time * 0.3;
      const r = x * 2.3 - y * 1.1 + Math.sin(x * 0.8 - time * 0.3) * 1.4 - time * 0.24;
      const fold =
        (0.5 + 0.5 * Math.cos(q * 1.7)) ** 1.7 * 0.85 +
        (0.5 + 0.5 * Math.cos(q * 3.1 + r * 0.35)) ** 1.5 * 0.2 +
        Math.sin(r * 0.7) * 0.16 +
        Math.sin(x * 0.6 - y * 2 + time * 0.4) * 0.12;
      // where the rings meet the silk answers with a ring of its own
      const wave =
        knock > 0 && knock < 1 ? Math.sin((d - front) * 3.4) * Math.exp(-((d - front) ** 2) * 1.1) * 0.3 * (1 - knock) : 0;
      p.setZ(i, fold * amp + wave);
    });
    p.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  return { geometry, move };
}

// ---- rings

/** "Jolanda & Tito  ·  12 giugno 2027"; the names alone while the date is not known. */
export function engraving(content: InviteContent, lines: InviteLines): string {
  const couple = [lines.a, lines.b].filter((name) => name !== null).join(" & ");
  return content.dateKnown ? `${couple}  ·  ${content.dateText}` : couple;
}

type Metal = THREE.MeshPhysicalMaterial;

function band(metal: string, ink: string, text: string, pen: Pen): THREE.Mesh<THREE.LatheGeometry, Metal> {
  const round = (v: number, k: number) => Math.sign(v) * Math.abs(v) ** k;
  const profile = Array.from({ length: 49 }, (_, j) => {
    const a = (j / 48) * 6.28319;
    return new THREE.Vector2(0.92 + 0.075 * round(Math.cos(a), 0.7), 0.17 * round(Math.sin(a), 0.62));
  });
  // the stage asks the letters beyond Latin-1 of the couple only in the face of the big names
  const font = italianaCovers(text) ? "italic" : "light";
  const map = tex(
    canvas(4096, 512, (g, w, h) => {
      g.fillStyle = metal;
      g.fillRect(0, 0, w, h);
      g.fillStyle = ink;
      g.textAlign = "center";
      for (const x of [0.25, 0.75]) {
        g.save();
        g.translate(w * x, h * 0.5 + 26);
        g.scale(1.7, 1);
        pen.line(g, text, 0, 0, 82, font, 980);
        g.restore();
      }
    }),
  );
  const mesh = new THREE.Mesh(
    new THREE.LatheGeometry(profile, 180),
    new THREE.MeshPhysicalMaterial({ map, metalness: 1, roughness: 0.13, envMapIntensity: 1.5 }),
  );
  mesh.castShadow = true;
  return mesh;
}

const STONES = 46;
function stones(): THREE.InstancedMesh<THREE.SphereGeometry, Metal> {
  const mesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.066, 6, 4),
    new THREE.MeshPhysicalMaterial({ color: "#ffffff", metalness: 0.85, roughness: 0.02, flatShading: true, envMapIntensity: 2.9 }),
    STONES,
  );
  const o = new THREE.Object3D();
  for (let i = 0; i < STONES; i++) {
    const a = (i / STONES) * 6.28319;
    o.position.set(Math.cos(a) * 0.995, 0, Math.sin(a) * 0.995);
    o.rotation.set(i * 1.3, -a, i * 0.7);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  return mesh;
}

const glint = () =>
  canvas(256, 256, (g) => {
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, "#fff");
    r.addColorStop(0.12, "#fff2d6aa");
    r.addColorStop(1, "#0000");
    g.fillStyle = r;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#fff8";
    g.fillRect(20, 126, 216, 4);
    g.fillRect(126, 20, 4, 216);
  });
/** The light on the metal: once when the rings meet, once, fainter, when all is still. */
export const glintLight = (t: number): number =>
  Math.exp(-(((t - MEET) / 0.16) ** 2)) * 0.9 + Math.exp(-(((t - 6.4) / 0.2) ** 2)) * 0.35;

export const rings: SceneModule = {
  length: 9.5,
  readable: 7.3,
  poster: 8.6,
  exposure: 1,
  bloom: [0.32, 0.5, 0.9],
  build({ scene, content, lines, pen, own, studio }) {
    const look = RINGS_TINTS[content.palette - 1]!;
    const ink = PRINT_INK.fedi[content.palette - 1]!;
    scene.background = new THREE.Color(look.back);
    scene.environment = studio(PANELS, "#8d7657");
    scene.environmentIntensity = 0.75;
    const { sun } = daylight(scene, { power: 2.5, x: -5, y: 5, z: 6 });

    const fine = silkGrid(96, 128);
    const coarse = silkGrid(48, 64);
    own(fine.geometry);
    own(coarse.geometry);
    const cloth = new THREE.Mesh(
      fine.geometry,
      new THREE.MeshPhysicalMaterial({
        color: look.silk,
        roughness: 0.36,
        sheen: 0.4,
        sheenRoughness: 0.3,
        sheenColor: new THREE.Color(look.sheen),
        envMapIntensity: 0.6,
      }),
    );
    // the bounds three.js keeps from the first frame would depend on what was drawn before
    cloth.frustumCulled = false;
    cloth.receiveShadow = true;
    cloth.position.z = -0.9;
    scene.add(cloth);

    const engraved = engraving(content, lines);
    const gold = band("#e8b765", "#6d4312", engraved, pen);
    const white = band("#efe9e0", "#6b6259", engraved, pen);
    const gems = stones();
    white.add(gems);
    const metals = [gold.material, white.material, gems.material].map((material) => ({ material, rough: material.roughness }));
    const pair = new THREE.Group();
    pair.add(gold, white);
    const flash = plane(3, 3, glow(glint()));
    const text = invitation(lines, pen, { width: 2.72, gold: look.gold, ink, light: look.light, visible: 0.65 });
    text.group.position.set(0, -0.72, 0.35);
    const tag = namesTag(lines.names, pen, 2.7, ink);
    tag.mesh.position.set(0, -1.35, 0.4);
    const glass = pane(
      2.94,
      3.8,
      look.light
        ? { tint: mixed(content.colors.bg, "#ffffff", 0.06), top: 0.5, low: 0.62, rim: 0.7, edge: look.gold }
        : { tint: mixed(look.silk, "#ffffff", 0.34), top: 0.68, low: 0.46, rim: 1, power: 1.18 },
    );
    glass.group.position.set(0, -0.71, 0.3);
    scene.add(pair, flash, glass.group, text.group, tag.mesh);
    const slow = slowDevice(scene);
    const blur = look.light ? BLUR.onDark : BLUR.onLight;

    return (real, time, camera) => {
      const t = sceneClock(real);
      const silk = slow() ? coarse : fine;
      cloth.geometry = silk.geometry;
      silk.move(t, time);

      // they turn around each other, closer and closer, until one goes through the other
      const meet = seg(t, 0, MEET, ease.soft);
      const up = seg(t, 2.9, 4.4);
      const orbit = Math.PI * 3 * meet;
      const apart = mix(0.98, 0.5, meet);
      const idle = Math.sin(time * 0.6);
      gold.position.set(-Math.cos(orbit) * apart, Math.sin(orbit) * 0.32 * (1 - meet), Math.sin(orbit) * 0.9 * (1 - meet * 0.999));
      white.position.copy(gold.position).negate();
      // the breath of the closed scene fades after the tap: no jump
      const breath = 0.1 * idle * (1 - seg(t, 0, 0.5));
      gold.rotation.set(Math.PI / 2 - 0.62 * (1 - meet) + breath,time * 0.35, 0.2 * (1 - meet));
      white.rotation.set(mix(Math.PI / 2 - 0.5, 0.12, meet) + 0.08 * idle * (1 - meet), -time * 0.3, 0);
      const moving = motion(t);
      for (const { material, rough } of metals) {
        material.roughness = mix(rough, Math.max(rough, blur.rough), moving);
        material.color.setScalar(mix(1, blur.shine, moving));
      }
      sun.shadow.intensity = mix(1, MOVING_SHADOW, moving);
      pair.scale.setScalar(mix(0.82, 0.6, up));
      pair.position.set(0, mix(0.55, 1.66, up), mix(0.7, 0.5, up));
      pair.rotation.set(
        0.35 * meet + Math.sin(time * 0.7) * 0.1 * meet,
        meet * (Math.sin(time * 0.55) * 0.5 + seg(t, MEET, 6.4, ease.soft) * 6.28319),
        -0.18 * meet,
      );
      flash.position.set(0.05, pair.position.y, 1.3);
      flash.material.opacity = glintLight(t);
      flash.scale.setScalar(0.5 + clamp((t - 2.3) * 1.2) * 0.5);
      scene.environmentRotation.set(0, time * 0.22, 0);
      tag.show(1 - seg(t, 0.1, 1));
      text.show(seg(t, 3.5, 5.7, ease.soft));
      glass.show(seg(t, 3.1, 4.5, ease.soft), slow());
      sun.position.x = -5 + Math.sin(time * 0.35) * 1.2;
      camera.position.set(Math.sin(time * 0.28) * 0.18, 0, mix(8.1, 8.9, up));
      camera.lookAt(0, 0, 0);
    };
  },
};
