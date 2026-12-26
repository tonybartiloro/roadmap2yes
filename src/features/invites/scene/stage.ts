import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { InviteContent, StyleId } from "@/domain/invites";
import { studio, type SceneModule, type SceneUpdate } from "./kit";
import { QUALITY_STEPS, createGovernor, stepsFor, type QualityStep } from "./quality";
import { createPen, inviteLines, loadInviteFonts, type FontFamilies } from "./text";

/**
 * One canvas, one invitation at a time (plan section 3). Load this file with `import("…/scene/stage")`: it brings
 * three.js. Only `load` picks a scene, so a guest downloads the engine and one style.
 */

/** Each style in its own chunk. */
const SCENES: Readonly<Record<StyleId, () => Promise<SceneModule>>> = {
  ceralacca: () => import("./wax").then((m) => m.wax),
  fioritura: () => import("./roses").then((m) => m.roses),
  fedi: () => import("./rings").then((m) => m.rings),
  "nero-oro": () => import("./noir").then((m) => m.noir),
  champagne: () => import("./champagne").then((m) => m.champagne),
  luci: () => import("./lights").then((m) => m.lights),
};

export type StageOptions = Readonly<{
  fonts: FontFamilies;
  /** Omitted: starts high and goes down on a slow device. Given: that step and never another (video, GIF, tests). */
  quality?: QualityStep;
  /** Omitted: the CSS size of the canvas, read again by `resize()`. Given: a size of its own (video, GIF). */
  size?: Readonly<{ width: number; height: number }>;
  /** The animation cannot go on: show the still card and call `dispose()`. Called once. */
  onFallback?: (reason: "slow" | "lost") => void;
}>;

export type StageStats = Readonly<{
  textures: number;
  geometries: number;
  drawCalls: number;
  quality: QualityStep;
}>;

export type Stage = Readonly<{
  /**
   * Waits for fonts and scene, frees the invitation shown before and draws the new one closed. Rejects if it cannot.
   * Null when a later `load` or `dispose` made it useless.
   */
  load(content: InviteContent): Promise<{ length: number; readable: number; poster: number } | null>;
  /** `t` = seconds from the opening, negative = closed; `time` >= 0 = seconds that always run. Same values, same picture. */
  draw(t: number, time: number): void;
  resize(): void;
  stats(): StageStats;
  /** Gives everything back, WebGL context included: the same canvas element cannot be used for another stage. */
  dispose(): void;
}>;

/** Vertical angle at 4:5, the shape the scenes are framed for. */
const FOV = 34;
/** A narrower frame keeps this shape's width in view. */
const NARROWEST = 0.76;

type Shown = {
  update: SceneUpdate;
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  free(): void;
};

const isTexture = (value: unknown): value is THREE.Texture =>
  typeof value === "object" && value !== null && "isTexture" in value;

function freeMaterial(material: THREE.Material): void {
  for (const value of Object.values(material)) if (isTexture(value)) value.dispose();
  if (material instanceof THREE.ShaderMaterial)
    for (const { value } of Object.values(material.uniforms)) if (isTexture(value)) value.dispose();
  material.dispose();
}

function freeScene(scene: THREE.Scene): void {
  scene.traverse((object) => {
    const { geometry, material } = object as Partial<THREE.Mesh>;
    geometry?.dispose();
    for (const m of material ? [material].flat() : []) freeMaterial(m);
    // lights hold the shadow maps, instanced meshes their matrices
    if (object instanceof THREE.Light || object instanceof THREE.InstancedMesh) object.dispose();
  });
}

/** What the glass sees behind it is drawn on a surface of the renderer's own, one a scene, which three.js never frees. */
function freeSeenThrough(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  scene.traverse((object) => {
    const { material } = object as Partial<THREE.Mesh>;
    if (!(material instanceof THREE.MeshPhysicalMaterial) || !material.transmission) return;
    const { uniforms } = renderer.properties.get(material) as { uniforms?: Record<string, THREE.IUniform> };
    const seen: unknown = uniforms?.["transmissionSamplerMap"]?.value;
    if (isTexture(seen)) seen.renderTarget?.dispose();
  });
}

/** Throws when the browser gives no WebGL. */
export function createStage(canvas: HTMLCanvasElement, options: StageOptions): Stage {
  const { fonts, onFallback } = options;
  const steps = options.quality ? [options.quality] : stepsFor(window.devicePixelRatio);
  const governor = options.quality ? null : createGovernor(steps.length);
  let quality = steps[0] ?? QUALITY_STEPS[0]!;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // what is seen through the glass is blurred anyway: a third of the pixels is enough
  renderer.transmissionResolutionScale = 0.35;
  const camera = new THREE.PerspectiveCamera(FOV, 0.8, 0.1, 80);
  const pen = createPen(fonts);
  let shown: Shown | null = null;
  let turn = 0;
  let over = false;

  const stop = (reason: "slow" | "lost") => {
    if (over) return;
    over = true;
    onFallback?.(reason);
  };
  const onLost = () => stop("lost");
  canvas.addEventListener("webglcontextlost", onLost);

  const resize = () => {
    const width = Math.max(1, options.size?.width ?? canvas.clientWidth);
    const height = Math.max(1, options.size?.height ?? canvas.clientHeight);
    renderer.setPixelRatio(quality.density);
    renderer.setSize(width, height, false);
    if (shown) {
      shown.composer.setPixelRatio(quality.density);
      shown.composer.setSize(width, height);
      shown.bloom.enabled = quality.bloom;
    }
    camera.aspect = width / height;
    const wide = Math.max(1, NARROWEST / camera.aspect);
    camera.fov = 2 * Math.atan(Math.tan((FOV * Math.PI) / 360) * wide) * (180 / Math.PI);
    camera.updateProjectionMatrix();
  };

  const build = (module: SceneModule, content: InviteContent, lines: ReturnType<typeof inviteLines>): Shown => {
    const scene = new THREE.Scene();
    const owned: { dispose(): void }[] = [];
    const own = <T extends { dispose(): void }>(resource: T): T => {
      owned.push(resource);
      return resource;
    };
    const free = () => {
      freeSeenThrough(scene, renderer);
      freeScene(scene);
      for (const resource of owned) resource.dispose();
    };
    try {
      const update = module.build({
        scene,
        content,
        lines,
        pen,
        own,
        studio: (panels, ambient) => own(studio(renderer, panels, ambient)).texture,
      });
      renderer.toneMappingExposure = module.exposure;
      const target = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 });
      const composer = own(new EffectComposer(renderer, target));
      const bloom = own(new UnrealBloomPass(new THREE.Vector2(256, 256), ...module.bloom));
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(bloom);
      composer.addPass(own(new OutputPass()));
      return { update, composer, bloom, free };
    } catch (error) {
      free();
      throw error;
    }
  };

  const paint = (t: number, time: number) => {
    if (!shown) return;
    shown.update(t, time, camera);
    shown.composer.render();
  };

  resize();
  return {
    async load(content) {
      const mine = ++turn;
      const lines = inviteLines(content);
      const [module] = await Promise.all([SCENES[content.style](), loadInviteFonts(fonts, lines)]);
      if (over || mine !== turn) return null;
      shown?.free();
      shown = null;
      shown = build(module, content, lines);
      resize();
      // Once with everything in view: shaders and textures are ready before the tap. Only the closed frame is seen.
      paint(module.poster, 0);
      paint(-1, 0);
      governor?.reset();
      return { length: module.length, readable: module.readable, poster: module.poster };
    },
    draw(t, time) {
      if (over) return;
      paint(t, time);
      const verdict = governor?.frame(performance.now());
      if (verdict === "give-up") stop("slow");
      if (verdict === "lower") {
        quality = steps[governor!.step()]!;
        resize();
        // changing the size empties the canvas
        paint(t, time);
      }
    },
    resize,
    stats: () => ({
      textures: renderer.info.memory.textures,
      geometries: renderer.info.memory.geometries,
      drawCalls: renderer.info.render.calls,
      quality,
    }),
    dispose() {
      over = true;
      turn++;
      canvas.removeEventListener("webglcontextlost", onLost);
      shown?.free();
      shown = null;
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
