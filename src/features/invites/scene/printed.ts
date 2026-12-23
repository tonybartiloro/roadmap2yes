import * as THREE from "three";
import { mask, plane, tex, type Draw } from "./kit";
import { namesStrip, weddingWords, type InviteLines, type Pen } from "./text";

/** Words printed on nothing, shared by Fioritura and Fedi: a soft diagonal edge uncovers them. */

export type Printed = Readonly<{
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial | THREE.MeshBasicMaterial>;
  /** 0 = nothing to see, 1 = all. */
  show(k: number): void;
}>;

function printed(width: number, w: number, h: number, draw: Draw, color: string, metal: boolean): Printed {
  const alphaMap = tex(mask(w, h, draw), false);
  const flat = { color, alphaMap, transparent: true, depthWrite: false };
  const material = metal
    ? new THREE.MeshPhysicalMaterial({ ...flat, metalness: 1, roughness: 0.3, bumpMap: alphaMap, bumpScale: 1.6, envMapIntensity: 1.2 })
    : new THREE.MeshBasicMaterial(flat);
  const reveal = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uReveal = reveal;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vR;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvR = uv;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vR;\nuniform float uReveal;")
      .replace(
        "#include <alphamap_fragment>",
        "#include <alphamap_fragment>\ndiffuseColor.a *= smoothstep(0., .22, uReveal * 1.6 - (vR.x * .3 + (1. - vR.y) * .95));",
      );
  };
  const mesh = plane(width, (width * h) / w, material);
  return {
    mesh,
    show(k) {
      reveal.value = k;
      mesh.visible = k > 0;
    },
  };
}

export type InvitationOptions = Readonly<{
  width: number;
  gold: string;
  ink: string;
  /** Width of the text over the width of the frame when the invitation is open. */
  visible: number;
  /** On a dark ground the gold also gives a little light of its own. */
  light?: boolean;
}>;

/** The whole wedding text: gold for the couple, ink for the rest. */
export function invitation(lines: InviteLines, pen: Pen, { width, gold, ink, visible, light = false }: InvitationOptions) {
  const words = (part: "foil" | "ink"): Draw => (g, w, h) => weddingWords(g, w, h, lines, pen, { part, frame: false, visible });
  const a = printed(width, 1248, 1800, words("foil"), gold, true);
  const b = printed(width, 1248, 1800, words("ink"), ink, false);
  if (light && a.mesh.material instanceof THREE.MeshPhysicalMaterial) {
    a.mesh.material.emissive.set(gold);
    a.mesh.material.emissiveIntensity = 0.4;
  }
  // over everything: a falling petal or a rose of the wreath never hides a word
  a.mesh.material.depthTest = b.mesh.material.depthTest = false;
  b.mesh.position.z = 0.004;
  a.mesh.renderOrder = b.mesh.renderOrder = 9;
  const group = new THREE.Group();
  group.add(a.mesh, b.mesh);
  return {
    group,
    show(k: number) {
      a.show(k);
      b.show(k);
    },
  };
}

/** The guests' names on the closed invitation. One or two on the prototype's strip; more get the height for more lines. */
export function namesTag(names: readonly string[], pen: Pen, width: number, color: string): Printed {
  const height = names.length > 2 ? 560 : 248;
  return printed(
    width,
    1320,
    height,
    (g, w, h) => namesStrip(g, names, pen, { x: w / 2, y: h / 2 + 44.64, size: 150, maxWidth: w * 0.94, maxHeight: h * 0.92 }),
    color,
    false,
  );
}
