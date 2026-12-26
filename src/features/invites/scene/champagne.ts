import * as THREE from "three";
import { mix as mixed } from "../mix";
import {
  WARM_STUDIO,
  abundance,
  bokehDot,
  canvas,
  clamp,
  ease,
  glow,
  lettering,
  lightsCloud,
  mix,
  pane,
  plane,
  rnd,
  seg,
  softDot,
  tex,
  type SceneModule,
  type SceneUpdate,
  seenThroughGlass,
} from "./kit";
import { namesStrip, partyWords } from "./text";

/** "Champagne": two coupes that toast, a few drops, and the bubbles that rise around the names. */

type Rgb = readonly [number, number, number];
type Three<T> = readonly [T, T, T];
type Tint = Readonly<{
  ground: string;
  /** From the middle of the room outwards; the edge is `ground`. */
  room: Three<string>;
  /** Linear colours of the wine: bottom, middle, top, surface in the centre, surface at the glass. */
  wine: readonly [Rgb, Rgb, Rgb, Rgb, Rgb];
  drop: readonly [string, string];
  lights: Three<string>;
}>;

const GOLDEN = {
  wine: [[0.13, 0.04, 0.004], [0.5, 0.2, 0.026], [0.78, 0.42, 0.11], [0.62, 0.3, 0.055], [0.95, 0.62, 0.24]],
  drop: ["#ffc65f", "#e08a2a"],
  lights: ["#ffb45a", "#ffcf8a", "#ff9a45"],
} as const;

/** Colours of the materials, one per palette 1-5 of `STYLES.champagne`: chosen by eye under the light of the scene. */
export const CHAMPAGNE_TINTS: readonly [Tint, Tint, Tint, Tint, Tint] = [
  { ...GOLDEN, ground: "#0b0503", room: ["#743809", "#47210e", "#1e0f07"], lights: ["#ff8b3a", "#ffc07a", "#ff6e2c"] },
  {
    ground: "#080306",
    room: ["#5c1f30", "#34101c", "#17070d"],
    wine: [[0.15, 0.016, 0.014], [0.56, 0.12, 0.07], [0.82, 0.34, 0.22], [0.66, 0.2, 0.12], [0.97, 0.5, 0.36]],
    drop: ["#ff9f86", "#dd5a45"],
    lights: ["#ff9f8a", "#ffc7b0", "#ff7f7a"],
  },
  { ...GOLDEN, ground: "#03060d", room: ["#1c3358", "#101e3a", "#070e1e"] },
  { ...GOLDEN, ground: "#020806", room: ["#0f4c3a", "#082c22", "#041410"] },
  { ...GOLDEN, ground: "#0e0301", room: ["#9c3a10", "#5e2108", "#260c03"], drop: ["#ffb566", "#e0702a"], lights: ["#ff6a2c", "#ffb070", "#ff4a1c"] },
];

/** The glasses touch. */
export const TOAST = 1.75;
const LENGTH = 9.5;
const FIZZ = 90;
const DROPS = 130;
const BUBBLES = 420;

/** The camera at the end, and the plane of the words. */
const CAMERA_Z = 9.5;
const WORDS = { w: 3.9, h: 4.88, y: 0.04, z: 1.2 } as const;

/** Light of the toast: one soft swell, never a flash. */
export const toastLight = (t: number): number =>
  clamp(Math.exp(-(((t - TOAST - 0.07) / 0.14) ** 2)) * 0.6 + ring(t) * 0.1);
/** How much the glasses still ring after they have touched. */
const ring = (t: number): number => (t > TOAST ? Math.exp(-(t - TOAST) * 2.6) : 0);

/** Way made by a bubble of speed 1. It slows down during the animation, then keeps the pace it has: it never stops. */
export function travelled(t: number): number {
  const s = Math.max(0, t - 1.8);
  const last = LENGTH - 1.8;
  const slowed = (q: number) => (q * 3.1) / (1 + q * 0.12);
  return s <= last ? slowed(s) : slowed(last) + ((s - last) * 3.1) / (1 + last * 0.12) ** 2;
}

const ROWS = 48;
/** Half width of the words at 48 heights, top to bottom, with a little air around: 0 = nothing written there. */
export function outline(words: HTMLCanvasElement): number[] {
  const columns = 160;
  const small = canvas(columns, ROWS, (g, w, h) => {
    g.imageSmoothingQuality = "high";
    g.drawImage(words, 0, 0, w, h);
  });
  const { data } = small.getContext("2d")!.getImageData(0, 0, columns, ROWS);
  const half = Array.from({ length: ROWS }, (_, row) => {
    let most = 0;
    for (let x = 0; x < columns; x++)
      if (data[(row * columns + x) * 4]! > 12) most = Math.max(most, Math.abs(x + 0.5 - columns / 2) + 0.5);
    return (most / columns) * WORDS.w;
  });
  return half.map((_, row) => Math.max(...half.slice(Math.max(0, row - 2), row + 3)));
}

/** 0 where a bubble of this radius would touch the words, 1 around them. The place is the one the guest sees, on their plane. */
export function besideWords(half: readonly number[], x: number, y: number, z: number, radius: number): number {
  const k = (CAMERA_Z - WORDS.z) / (CAMERA_Z - z);
  const row = (0.5 - (y * k - WORDS.y) / WORDS.h) * ROWS - 0.5;
  const above = Math.floor(row);
  const free = (i: number) => {
    const width = half[i] ?? 0;
    return width === 0 ? 1 : clamp((Math.abs(x * k) - radius * k - width - 0.08) / 0.15);
  };
  return mix(free(above), free(above + 1), row - above);
}

const FACING =
  "varying vec3 n,v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}";
const vec3 = (c: Rgb) => `vec3(${c.map((v) => v.toFixed(4)).join(",")})`;
const light = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false } as const;

/** Two champagne coupes, turned on a lathe: outside, rim, inside. They share shapes and materials. */
function coupes(scene: THREE.Scene, [deep, gold, pale, middle, edge]: Tint["wine"]) {
  const V = (x: number, y: number) => new THREE.Vector2(x, y);
  const curve = (points: readonly (readonly [number, number])[], n: number) =>
    new THREE.SplineCurve(points.map(([x, y]) => V(x, y))).getPoints(n);
  const outer = [[0.58, -1.475], [0.4, -1.44], [0.12, -1.38], [0.05, -1.25], [0.04, -0.7], [0.045, -0.3], [0.09, -0.16], [0.34, -0.09], [0.66, 0.05], [0.86, 0.26], [0.95, 0.5]] as const;
  const inner = [[0.93, 0.505], [0.835, 0.27], [0.64, 0.075], [0.33, -0.055], [0, -0.1]] as const;
  const bowl = new THREE.LatheGeometry([...curve(outer, 60), ...curve(inner, 40)], 96);
  const foot = new THREE.LatheGeometry([V(0, -1.5), V(0.56, -1.5), V(0.58, -1.475)], 96);
  const wine = new THREE.LatheGeometry(
    [V(0, 0.33), ...([[0.857, 0.33], [0.8, 0.235], [0.62, 0.085], [0.32, -0.04], [0, -0.085]] as const).map(([x, y]) => V(x * 0.95, y + 0.012))],
    96,
  );
  const shine = new THREE.MeshPhysicalMaterial({ ...light, color: "#000000", roughness: 0.03, envMapIntensity: 1.5, side: THREE.DoubleSide });
  const rim = new THREE.ShaderMaterial({
    ...light,
    side: THREE.DoubleSide,
    vertexShader: FACING,
    fragmentShader:
      "varying vec3 n,v;void main(){float f=pow(1.-abs(dot(normalize(n),normalize(v))),3.2);gl_FragColor=vec4(vec3(1.,.8,.55)*(f*.42+.006),1.);}",
  });
  const wineMat = new THREE.ShaderMaterial({
    vertexShader:
      "varying vec3 n,v;varying float h,r;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);h=position.y;r=length(position.xz);gl_Position=projectionMatrix*p;}",
    fragmentShader: `varying vec3 n,v;varying float h,r;void main(){float f=pow(1.-abs(dot(normalize(n),normalize(v))),1.6);
      float k=clamp((h+.085)/.415,0.,1.);vec3 pale=${vec3(pale)};
      vec3 c=mix(${vec3(deep)},${vec3(gold)},smoothstep(0.,.75,k));c=mix(c,pale,smoothstep(.72,1.,k)*.75);c+=pale*f*.22;
      if(h>.329)c=mix(${vec3(middle)},${vec3(edge)},smoothstep(.55,.84,r));
      gl_FragColor=vec4(c*.92,1.);}`,
  });
  const sphere = new THREE.SphereGeometry(1, 10, 8);
  const pearl = new THREE.MeshPhysicalMaterial({ color: "#fff3cf", roughness: 0.1, emissive: new THREE.Color("#ffe9b8"), emissiveIntensity: 0.55 });
  return [-1, 1].map((side) => {
    const group = new THREE.Group();
    const liquid = new THREE.Mesh(wine, wineMat);
    const fizz = new THREE.InstancedMesh(sphere, pearl, FIZZ);
    fizz.frustumCulled = false;
    const cup = [new THREE.Mesh(bowl, shine), new THREE.Mesh(bowl, rim), new THREE.Mesh(foot, rim)];
    for (const part of cup) seenThroughGlass(part, 2);
    group.add(liquid, ...cup, fizz);
    scene.add(group);
    return { side, group, liquid, fizz };
  });
}

/** Hollow bubbles: a bright rim, a highlight, almost nothing in the middle. */
function risingBubbles(): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 14, 10),
    new THREE.ShaderMaterial({
      ...light,
      vertexShader:
        "varying vec3 n,v;void main(){mat4 m=modelViewMatrix*instanceMatrix;vec4 p=m*vec4(position,1.);n=normalize(mat3(m)*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}",
      fragmentShader:
        "varying vec3 n,v;void main(){vec3 q=normalize(n);float f=1.-abs(dot(q,normalize(v)));float s=pow(max(dot(q,normalize(vec3(-.45,.6,.66))),0.),70.),b=pow(max(dot(q,normalize(vec3(.4,-.6,.6))),0.),9.);gl_FragColor=vec4(vec3(1.,.62,.24)*(pow(f,2.6)*.8+.035+b*.16)+vec3(1.,.93,.78)*s*1.5,1.);}",
    }),
    BUBBLES,
  );
  mesh.frustumCulled = false;
  return mesh;
}

export const champagne: SceneModule = {
  length: LENGTH,
  readable: 5.6,
  poster: 8.6,
  exposure: 1.08,
  bloom: [0.42, 0.7, 0.72],
  build({ scene, content, lines, pen, studio }): SceneUpdate {
    const look = CHAMPAGNE_TINTS[content.palette - 1]!;
    const back = canvas(512, 640, (g, w, h) => {
      g.fillStyle = look.ground;
      g.fillRect(0, 0, w, h);
      const r = g.createRadialGradient(w * 0.5, h * 0.62, 0, w * 0.5, h * 0.62, h * 0.72);
      const [centre, around, far] = look.room;
      for (const [at, color] of [[0, centre], [0.28, around], [0.6, far], [1, look.ground]] as const) r.addColorStop(at, color);
      g.fillStyle = r;
      g.fillRect(0, 0, w, h);
    });
    scene.background = new THREE.Color(look.ground);
    scene.add(plane(17, 21, new THREE.MeshBasicMaterial({ map: tex(back) }), 0, 0, -7));
    scene.environment = studio(WARM_STUDIO, "#24150a");
    scene.environmentIntensity = 1.1;
    const lamp = new THREE.PointLight("#ffd49a", 26, 20, 1.6);
    lamp.position.set(2.5, 3.5, 4);
    scene.add(lamp);

    const far = lightsCloud(
      scene,
      46,
      bokehDot,
      (i) => ({
        p: [(rnd(i) - 0.5) * 12, 1.4 + (rnd(i + 1) - 0.5) * 8, -5.5 + rnd(i + 2) * 2] as const,
        s: 0.35 + rnd(i + 3) * 0.8,
        power: 0.04 + rnd(i + 4) * 0.12,
        pace: 0.4 + rnd(i + 5),
      }),
      look.lights,
    );
    seenThroughGlass(far.group, 1);
    const cups = coupes(scene, look.wine);
    const rise = risingBubbles();
    seenThroughGlass(rise, 3);
    const drops = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 12, 9),
      new THREE.MeshPhysicalMaterial({ color: look.drop[0], roughness: 0.04, emissive: new THREE.Color(look.drop[1]), emissiveIntensity: 0.5, envMapIntensity: 2, clearcoat: 1 }),
      DROPS,
    );
    drops.frustumCulled = false;
    const spark = plane(3.2, 3.2, glow(softDot()), 0, 1.15, 1.4);
    spark.material.color.set("#ffdf9f");
    scene.add(rise, drops, spark);

    // one or two names on the prototype's strip; more get more lines, under the feet of the glasses
    const tagH = lines.names.length > 2 ? 350 : 248;
    const tag = plane(
      3.3,
      (3.3 * tagH) / 1320,
      lettering(1320, tagH, (g, w, h) =>
        namesStrip(g, lines.names, pen, { x: w / 2, y: h / 2 + 44.64, size: 150, maxWidth: w * 0.94, maxHeight: h * 0.92 }),
      ),
      0,
      -1.45,
      1.6,
    );
    const text = plane(
      WORDS.w,
      WORDS.h,
      lettering(1440, 1800, (g, w, h) => partyWords(g, w, h, lines, pen), "#f4cb86"),
      0,
      WORDS.y,
      WORDS.z,
    );
    const glass = pane(3.4, 4.6, { tint: mixed(content.colors.bg, "#ffffff", 0.05), top: 0.42, low: 0.56, rim: 0.7, edge: "#f4cb86" }, 0.5);
    scene.add(glass.group, tag, text);
    const written = outline(text.material.alphaMap!.image as HTMLCanvasElement);

    const share = abundance(scene);
    const o = new THREE.Object3D();
    const put = (mesh: THREE.InstancedMesh, i: number, size: number) => {
      o.scale.setScalar(Math.max(size, 0.0001));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    };

    return (t, time, camera) => {
      const near = seg(t, 0.1, TOAST);
      const hit = ring(t);
      const part = seg(t, 2.2, 4);
      const many = share();

      cups.forEach(({ side, group, liquid, fizz }, i) => {
        const tilt = side * (0.05 + near * 0.2) * (1 - part * 0.4) - side * hit * 0.09 * Math.cos((t - TOAST) * 16);
        group.position.set(
          side * (mix(1.5, 0.93, near) + part * 1.9 + hit * 0.05),
          mix(0.35, 0.62, near) - part * 3.4 + Math.sin(time * 0.9 + i) * 0.03,
          i * 0.06,
        );
        group.rotation.z = tilt;
        group.scale.setScalar(1.02);
        liquid.rotation.z = -tilt * 0.2 + Math.sin(time * 3 + i) * 0.012 + hit * 0.08 * Math.sin(t * 19);
        fizz.count = Math.round(FIZZ * many);
        for (let k = 0; k < fizz.count; k++) {
          const q = (time * (0.32 + rnd(k) * 0.4) + rnd(k + 1)) % 1;
          const a = rnd(k + 2) * 6.283;
          const d = Math.sqrt(rnd(k + 3)) * 0.7;
          o.position.set(Math.cos(a) * d, mix(-0.02 + d * d * 0.28, 0.33, q), Math.sin(a) * d);
          put(fizz, k, 0.004 + rnd(k + 4) * 0.007);
        }
        fizz.instanceMatrix.needsUpdate = true;
      });

      drops.visible = t > TOAST && t < 4.1;
      for (let i = 0; i < DROPS; i++) {
        const q = t - 1.77 - rnd(i) * 0.05;
        const a = 0.25 + rnd(i + 1) * 2.64;
        const v = 1.2 + rnd(i + 2) * 2.7;
        o.position.set(Math.cos(a) * v * q * 0.9, 1.16 + Math.sin(a) * v * q - 2.3 * q * q, (rnd(i + 3) - 0.4) * 2.4 * q);
        put(drops, i, q > 0 && q < 2.2 ? (0.01 + rnd(i + 4) ** 3 * 0.042) * clamp(q * 4) : 0);
      }
      drops.instanceMatrix.needsUpdate = true;

      // the bubbles take over: they start with the toast, slow down, and leave the middle to the words
      const flow = seg(t, 1.9, 3.4, ease.soft);
      const calm = seg(t, 3.6, 4.9);
      const way = travelled(t);
      rise.visible = flow > 0;
      rise.count = Math.round(BUBBLES * many);
      for (let i = 0; i < rise.count; i++) {
        const base = -5.4 - rnd(i + 1) * 5.5 + way * (0.5 + rnd(i) * 1.1);
        const y = ((((base + Math.sin(time * 2 + i) * 0.04 + 5.4) % 10.8) + 10.8) % 10.8) - 5.4;
        const x = (rnd(i + 2) - 0.5) * 7.4 + Math.sin(time * 1.4 + i * 2) * 0.07;
        const z = -3.6 + rnd(i + 3) * 6.4;
        o.position.set(x, y, z);
        const size = 0.012 + rnd(i + 4) ** 4 * 0.15;
        put(rise, i, base > -5.4 ? flow * size * mix(1, besideWords(written, x, y, z, size), calm) : 0);
      }
      rise.instanceMatrix.needsUpdate = true;

      spark.material.opacity = toastLight(t);
      spark.visible = spark.material.opacity > 0.001;
      spark.scale.setScalar(0.42 + hit * 0.3);
      far.all.forEach(({ m, power, pace }, i) => {
        m.visible = i < 46 * many;
        m.material.opacity = power * (0.7 + 0.3 * Math.sin(time * pace + i));
      });
      // they sink with the opening and stay in view after it
      far.group.position.y = -Math.min(t, LENGTH) * 0.05;

      tag.material.opacity = 1 - seg(t, 0.2, 1.1);
      tag.visible = tag.material.opacity > 0.01;
      text.material.opacity = seg(t, 3.7, 5.4, ease.soft);
      text.visible = text.material.opacity > 0;
      text.position.z = WORDS.z - 0.5 * (1 - seg(t, 3.6, 6, ease.out));
      text.rotation.y = Math.sin(t * 0.7) * 0.07;
      text.rotation.x = Math.sin(t * 0.55 + 1) * 0.05;
      glass.show(seg(t, 3.3, 4.7, ease.soft), many < 1);
      glass.group.position.set(0, text.position.y, text.position.z - 0.03);
      glass.group.rotation.copy(text.rotation);
      lamp.position.x = 2.5 + Math.sin(t * 0.8) * 3;
      camera.position.set(Math.sin(time * 0.3) * 0.12, mix(0.5, 0, part), mix(8.4, CAMERA_Z, part));
      camera.lookAt(0, 0, 0);
    };
  },
};
