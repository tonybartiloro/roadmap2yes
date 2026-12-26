import * as THREE from "three";
import { mix as mixed } from "../mix";
import {
  WARM_STUDIO,
  abundance,
  bokehDot,
  canvas,
  clamp,
  ease,
  lettering,
  lightsCloud,
  mix,
  pane,
  plane,
  rnd,
  seg,
  softDot,
  tex,
  type Draw,
  type SceneModule,
  type SceneUpdate,
  seenThroughGlass,
} from "./kit";
import { namesStrip, partyWords } from "./text";

/** "Luci in giardino": strings of bulbs light up one after the other over the villa at dusk, then all goes out of focus. */

type Tint = Readonly<{
  ground: string;
  /** From the top of the sky to the horizon. */
  sky: readonly [string, string, string, string, string, string];
  /** Far, near. */
  hills: readonly [string, string];
  /** Tone of the garden out of focus. */
  soft: string;
}>;

const GROUND = "#0a1420";
/** Colours of the materials, one per palette 1-5 of `STYLES.luci`: chosen by eye under the light of the scene. */
export const LIGHTS_TINTS: readonly [Tint, Tint, Tint, Tint, Tint] = [
  { ground: GROUND, sky: ["#081222", "#14304a", "#3b5668", "#a07a6a", "#e2a270", "#f0bd86"], hills: ["#6c5a62", "#3f4048"], soft: "#a39aa6" },
  { ground: GROUND, sky: ["#040817", "#0a1636", "#13295a", "#22427c", "#3f649e", "#6d8cba"], hills: ["#2a4270", "#172544"], soft: "#9aa6c4" },
  { ground: GROUND, sky: ["#0c0a22", "#261d4c", "#4f3470", "#955678", "#dd8a8c", "#f2b79c"], hills: ["#6b4568", "#3c2c4c"], soft: "#a596ac" },
  { ground: GROUND, sky: ["#04141a", "#0a2f35", "#1d5352", "#5c7f6a", "#b9ae76", "#e6cd90"], hills: ["#476457", "#25393a"], soft: "#98a69c" },
  { ground: GROUND, sky: ["#1c0c10", "#4c1c12", "#933a14", "#d0601f", "#ee9244", "#ffc68a"], hills: ["#7a3420", "#3e2220"], soft: "#b8948a" },
];

/** Power of a bulb `d` seconds after its turn: it catches, hesitates, then grows. */
export const wake = (d: number): number => (d < 0 ? 0 : d < 0.07 ? 0.7 : d < 0.13 ? 0.25 : clamp(0.6 + d * 1.6));

const dusk = (look: Tint): Draw => (g, w, h) => {
  const v = g.createLinearGradient(0, 0, 0, h);
  ([0, 0.34, 0.56, 0.68, 0.75, 0.8] as const).forEach((at, i) => v.addColorStop(at, look.sky[i]!));
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 130; i++) {
    g.fillStyle = `rgba(255,248,230,${rnd(i) * 0.75})`;
    g.beginPath();
    g.arc(rnd(i + 1) * w, rnd(i + 2) ** 1.5 * h * 0.5, 0.5 + rnd(i + 3) * 1.2, 0, 7);
    g.fill();
  }
  const hill = (y: number, a: number, f: number, color: string, p: number) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * f + p) * a + Math.sin(x * f * 2.3 + p) * a * 0.4);
    g.lineTo(w, h);
    g.fill();
  };
  hill(h * 0.735, 26, 0.006, look.hills[0], 0);
  hill(h * 0.765, 22, 0.008, look.hills[1], 2);
  villa(g, w, h);
  hill(h * 0.8, 12, 0.011, "#171d20", 1);
};

/** The villa, with the windows lit. */
const villa: Draw = (g, w, h) => {
  g.fillStyle = "#23262d";
  g.fillRect(w * 0.37, h * 0.725, w * 0.26, h * 0.075);
  g.fillRect(w * 0.455, h * 0.69, w * 0.09, h * 0.1);
  g.beginPath();
  g.moveTo(w * 0.36, h * 0.727);
  g.lineTo(w * 0.385, h * 0.708);
  g.lineTo(w * 0.615, h * 0.708);
  g.lineTo(w * 0.64, h * 0.727);
  g.moveTo(w * 0.448, h * 0.692);
  g.lineTo(w * 0.5, h * 0.672);
  g.lineTo(w * 0.552, h * 0.692);
  g.fill();
  g.shadowColor = "#ffb65c";
  g.shadowBlur = 12;
  g.fillStyle = "#ffd18a";
  for (const x of [0.39, 0.418, 0.47, 0.493, 0.516, 0.57, 0.598]) {
    // an arched window; `roundRect` is missing in the older Safari
    const left = w * x;
    const top = h * 0.742;
    const wide = w * 0.013;
    g.beginPath();
    g.moveTo(left, top + h * 0.028);
    g.lineTo(left, top + wide / 2);
    g.arc(left + wide / 2, top + wide / 2, wide / 2, Math.PI, 0);
    g.lineTo(left + wide, top + h * 0.028);
    g.fill();
  }
  g.shadowBlur = 0;
};

/** The same picture out of focus: made tiny and enlarged again, because Safari has no canvas `filter`. */
const outOfFocus = (picture: HTMLCanvasElement): HTMLCanvasElement => {
  const small = canvas(56, 70, (g, w, h) => {
    g.imageSmoothingQuality = "high";
    g.drawImage(picture, 0, 0, w, h);
  });
  return canvas(1024, 1280, (g, w, h) => {
    g.imageSmoothingQuality = "high";
    g.drawImage(small, 0, 0, w, h);
  });
};

const tree = (seed: number, tall: boolean): Draw => (g, w, h) => {
  const greens = ["#0b1413", "#0e1a18", "#12211d", "#0a1110"] as const;
  for (let i = 0; i < 1500; i++) {
    const k = rnd(i + seed);
    const y = h * (0.04 + 0.94 * k);
    const half = tall
      ? 86 * Math.sin(Math.PI * Math.min(0.98, k * 0.72 + 0.03)) ** 0.8
      : 210 * Math.sin(Math.PI * Math.min(1, 0.1 + k * 0.9)) ** 0.6;
    const x = w / 2 + (rnd(i + seed + 3) - 0.5) * 2 * half;
    const r = tall ? 9 + rnd(i + 5) * 13 : 12 + rnd(i + 5) * 20;
    g.fillStyle = greens[i % 4]!;
    g.beginPath();
    g.ellipse(x, tall ? y : y * 0.62, r * (tall ? 0.5 : 1), r * (tall ? 1.3 : 0.7), rnd(i) * 3, 0, 7);
    g.fill();
  }
  if (tall) return;
  g.strokeStyle = "#0a1110";
  g.lineWidth = 30;
  g.beginPath();
  g.moveTo(w * 0.5, h * 0.5);
  g.bezierCurveTo(w * 0.44, h * 0.7, w * 0.56, h * 0.8, w * 0.48, h);
  g.stroke();
};

/** Cypresses and olive trees frame the garden, dark against the sunset. */
function garden(scene: THREE.Scene): void {
  const cypress = tex(canvas(512, 1024, tree(1, true)));
  const olive = tex(canvas(512, 1024, tree(40, false)));
  for (const [x, z, size, map] of [
    [-4.6, -9, 7.6, cypress], [-3.4, -12, 6.6, cypress], [4.9, -9.5, 8, cypress],
    [3.6, -13, 6.4, cypress], [-5.2, -5, 6.2, olive], [5.4, -5.4, 6.4, olive],
  ] as const) {
    const it = plane(size / 2, size, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }), x, size / 2 - 3.2, z);
    seenThroughGlass(it, 20 + z); // the nearest last
    scene.add(it);
  }
  const grass = canvas(64, 256, (g, w, h) => {
    const v = g.createLinearGradient(0, 0, 0, h);
    v.addColorStop(0, "#141a17");
    v.addColorStop(1, "#070a09");
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);
  });
  const lawn = plane(40, 26, new THREE.MeshBasicMaterial({ map: tex(grass) }), 0, -3.1, -9);
  // a tall phone also sees the grass at the guest's feet
  const feet = plane(40, 14, new THREE.MeshBasicMaterial({ color: "#070a09" }), 0, -3.1, 11);
  lawn.rotation.x = feet.rotation.x = -Math.PI / 2;
  scene.add(lawn, feet);
}

/** The strings: catenaries that cross over the garden and run towards the villa. Returns where the bulbs hang. */
function strings(scene: THREE.Scene): THREE.Vector3[] {
  const bulbs: THREE.Vector3[] = [];
  const wire = new THREE.LineBasicMaterial({ color: "#0a0d0e" });
  const swag = (a: THREE.Vector3, b: THREE.Vector3, sag: number, n: number) => {
    const at = (k: number) => new THREE.Vector3().lerpVectors(a, b, k).setY(mix(a.y, b.y, k) - sag * 4 * k * (1 - k));
    const points = Array.from({ length: 50 }, (_, i) => at(i / 49));
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), wire));
    for (let i = 0; i < n; i++) bulbs.push(at((i + 0.5) / n).add(new THREE.Vector3(0, -0.1, 0)));
  };
  const L = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (let i = 0; i < 6; i++) {
    const z = 2.4 - i * 2.7;
    const s = i % 2 ? 1 : -1;
    swag(L(-4.2 * s, 3.4 + (i % 3) * 0.12, z), L(4.2 * s, 3.05, z - 1.9), 0.82, 13);
  }
  swag(L(-4.4, 3.5, 3), L(-2.2, 2.5, -14), 0.8, 20);
  swag(L(4.4, 3.5, 3), L(2.2, 2.5, -14), 0.8, 20);
  return bulbs;
}

export const lights: SceneModule = {
  length: 9.5,
  readable: 5.4,
  poster: 8.6,
  exposure: 1.05,
  bloom: [0.5, 0.75, 0.6],
  build({ scene, content, lines, pen, studio }): SceneUpdate {
    const look = LIGHTS_TINTS[content.palette - 1]!;
    scene.background = new THREE.Color(look.ground);
    scene.environment = studio(WARM_STUDIO, "#1a1a1c");
    scene.environmentIntensity = 0.9;
    const sky = canvas(1024, 1280, dusk(look));
    scene.add(plane(34, 42.5, new THREE.MeshBasicMaterial({ map: tex(sky) }), 0, 8.5, -22));
    const soft = plane(34, 42.5, new THREE.MeshBasicMaterial({ map: tex(outOfFocus(sky)), color: look.soft, transparent: true }), 0, 8.5, -21.9);
    seenThroughGlass(soft, 1);
    scene.add(soft);
    garden(scene);

    const bulbs = strings(scene);
    const glass = new THREE.InstancedMesh(new THREE.SphereGeometry(0.062, 14, 12), new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }), bulbs.length);
    const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.026, 0.032, 0.075, 8), new THREE.MeshBasicMaterial({ color: "#0a0d0e" }), bulbs.length);
    scene.add(glass, caps);
    const o = new THREE.Object3D();
    bulbs.forEach((p, i) => {
      o.position.copy(p);
      o.updateMatrix();
      glass.setMatrixAt(i, o.matrix);
      o.position.y += 0.085;
      o.updateMatrix();
      caps.setMatrixAt(i, o.matrix);
    });
    const halo = lightsCloud(scene, bulbs.length, softDot, (i) => ({ p: bulbs[i]!.toArray(), s: 0.95 }), ["#ffb45a"]);
    /** From the guest towards the villa, with a little disorder. */
    const turnOf = bulbs.map((p) => 0.35 + ((4 - p.z) / 18) * 1.9 + rnd(p.x * 7 + p.z) * 0.2);

    const flies = lightsCloud(
      scene,
      70,
      softDot,
      (i) => ({
        p: [0, 0, 0] as const,
        s: 0.07 + rnd(i) * 0.12,
        a: rnd(i + 1) * 6.283,
        x: (rnd(i + 2) - 0.5) * 7,
        y: -2.7 + rnd(i + 3) * 4.4,
        z: -7 + rnd(i + 4) * 10,
      }),
      ["#ffd98c", "#ffc05a"],
    );
    const near = lightsCloud(
      scene,
      16,
      bokehDot,
      (i) => ({
        p: [(i % 2 ? 1 : -1) * (1.5 + rnd(i) * 1.7), -2.8 + rnd(i + 1) * 6, 3.4 + rnd(i + 2) * 1.6] as const,
        s: 0.4 + rnd(i + 3) * 0.75,
        power: 0.1 + rnd(i + 4) * 0.13,
      }),
      ["#ffb961", "#ffdca4"],
    );

    seenThroughGlass(flies.group, 30);
    halo.all.forEach(({ m, p }) => seenThroughGlass(m, 20 + p[2])); // among the trees, each at its distance

    const shadow = canvas(256, 256, (g, w, h) => {
      const r = g.createRadialGradient(128, 128, 10, 128, 128, 126);
      r.addColorStop(0, "rgba(5,10,16,.86)");
      r.addColorStop(0.55, "rgba(5,10,16,.6)");
      r.addColorStop(1, "rgba(5,10,16,0)");
      g.fillStyle = r;
      g.fillRect(0, 0, w, h);
    });
    const shade = plane(9, 9, new THREE.MeshBasicMaterial({ map: tex(shadow), transparent: true, depthWrite: false }));
    const text = plane(3.8, 4.75, lettering(1440, 1800, (g, w, h) => partyWords(g, w, h, lines, pen), "#f6cf8e"));
    text.scale.setScalar(0.96);
    // one or two names on the prototype's strip; more get more lines, on the dark lawn under the windows
    const tagH = lines.names.length > 2 ? 350 : 248;
    const tag = plane(
      3.5,
      (3.5 * tagH) / 1320,
      lettering(
        1320,
        tagH,
        (g, w, h) => namesStrip(g, lines.names, pen, { x: w / 2, y: h / 2 + 44.64, size: 150, maxWidth: w * 0.94, maxHeight: h * 0.92 }),
        "#f6cf8e",
      ),
    );
    const sheet = pane(3.42, 4.3, { tint: mixed(content.colors.bg, "#000000", 0.3), top: 0.6, low: 0.78, rim: 0.7, edge: "#f6cf8e", rough: 0.7 }, 0.5, true);
    scene.add(shade, sheet.group, text, tag);
    // the lawn comes towards the camera: the words stay in front of it
    for (const q of [shade, text, tag]) q.material.depthTest = false;
    shade.renderOrder = 8;
    tag.renderOrder = text.renderOrder = 9;

    const tagY = lines.names.length > 2 ? -2.22 : -2.12;
    const share = abundance(scene);
    const tint = new THREE.Color();
    /** Many sprites: those that give no light are not drawn at all. */
    const shine = (m: THREE.Sprite, power: number) => {
      m.material.opacity = power;
      m.visible = power > 0.002;
    };

    return (t, time, camera) => {
      const many = share();
      bulbs.forEach((_, i) => {
        const idle = t < 0.3 && i % 13 === 4 ? 0.55 + 0.3 * Math.sin(time * 2 + i) : 0;
        const v = Math.max(wake(t - turnOf[i]!), idle) * (0.93 + 0.07 * Math.sin(time * 1.6 + i));
        glass.setColorAt(i, tint.setRGB(0.07 + 2.1 * v, 0.06 + 1.5 * v, 0.05 + 0.82 * v));
        // fewer halos on a slow device, evenly along the strings, each a little stronger
        const lit = Math.floor((i + 1) * many) > Math.floor(i * many);
        shine(halo.all[i]!.m, lit ? (0.42 * v) / Math.sqrt(many) : 0);
      });
      glass.instanceColor!.needsUpdate = true;
      near.all.forEach(({ m, power }, i) =>
        shine(m, i < 16 * many ? power * seg(t, 1.2, 3) * (0.75 + 0.25 * Math.sin(time * 0.8 + i)) : 0),
      );

      const read = seg(t, 3.1, 4.9, ease.soft);
      tag.material.opacity = 1 - seg(t, 0.15, 1);
      tag.visible = tag.material.opacity > 0.01;
      text.material.opacity = read;
      text.visible = read > 0;
      text.rotation.y = Math.sin(t * 0.6) * 0.06;
      text.rotation.x = Math.sin(t * 0.5) * 0.04;
      soft.material.opacity = seg(t, 2.7, 4.4, ease.soft);
      soft.visible = soft.material.opacity > 0;
      sheet.show(seg(t, 2.8, 4.2, ease.soft), many < 1);
      sheet.group.rotation.copy(text.rotation);
      shade.material.opacity = (1 - seg(t, 0.1, 1)) * 0.35;

      const go = seg(t, 0, 5.2, ease.soft);
      const z = mix(13.2, 9.7, go);
      const aim = mix(0.5, -1, go);
      camera.position.set(Math.sin(time * 0.22) * 0.25, mix(-0.9, -0.35, go), z);
      camera.lookAt(0, aim, 0);
      const night = seg(t, 1.6, 3);
      flies.all.forEach(({ m, a, x, y, z: far }, i) => {
        m.position.set(x + Math.sin(time * 0.5 + a) * 0.5, y + Math.sin(time * 0.7 + a * 2) * 0.35, far);
        // behind the words, as the guest sees them, they are only a hint
        const beside = clamp((Math.abs(m.position.x) * (8.5 / (z - far)) - 1.3) / 0.4);
        shine(m, i < 70 * many ? night * Math.max(0, Math.sin(time * 1.3 + a * 3 + i)) * 0.95 * mix(1, mix(0.25, 1, beside), read) : 0);
      });
      // the words travel with the camera, the garden goes by; they stay under the last bulbs
      const low = camera.position.y + (aim * (8.5 / z) - camera.position.y) * 0.98;
      for (const q of [tag, text, shade])
        q.position.set(0, low + (q === tag ? tagY : q === text ? -0.44 : -0.24), z - 8.5 + (q === shade ? -0.3 : 0));
      sheet.group.position.set(0, low - 0.42, z - 8.5 - 0.03);
    };
  },
};
