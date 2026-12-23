import { Color, CustomBlending, DoubleSide, FrontSide, Matrix3, Matrix4, MaxEquation, MeshDepthMaterial, MeshStandardMaterial, OneFactor, RGBADepthPacking, Vector3, Vector4, ZeroFactor, type IUniform, type Texture } from "three";
import { LEVELS, PLACE } from "./drape";

export type Uniforms = Record<string, IUniform>;

/** Values every garment and the skin share, so an edge is cut in the same place on all of them. */
export const cutUniforms = () => ({
  uArm: { value: 0.34 }, uHem: { value: 0.4 }, uNeck: { value: 0.4 }, uVee: { value: 0 }, uStrap: { value: 0 }, uJacket: { value: 0 },
  /** The person's line: along the arm, height of the hem line, and neckline. */
  uLine: { value: new Vector3(1, 0, 1) }, uWarn: { value: new Vector3() }, uWarnA: { value: new Color() }, uWarnB: { value: new Color() }, uDraw: { value: 0 }, uInk: { value: new Color() }, uFeet: { value: 0 },
}) satisfies Uniforms;
export type CutUniforms = ReturnType<typeof cutUniforms>;
export const swingUniform = () => ({
  uTime: { value: 0 }, uSwing: { value: Array.from({ length: LEVELS }, () => new Vector4()) }, uYaw: { value: 0 }, uCarry: { value: new Matrix4() }, uFrom: { value: new Vector3() }, uTo: { value: new Vector3() },
  uLegs: { value: [] as Vector3[] }, uArms: { value: [] as Vector3[] },
});
/** Blinks and glances. The axis runs across her face, and the two points are the middles of her eyes. */
export const faceUniforms = () => ({ uShut: { value: 0 }, uAcross: { value: new Vector3(1, 0, 0) }, uEyes: { value: [new Vector3(), new Vector3()] }, uGlance: { value: new Matrix3() } });

const SHARED = /* glsl */ `
uniform float uArm, uHem, uNeck, uVee, uStrap, uJacket, uFeet, uDraw;
uniform vec3 uLine, uWarn, uWarnA, uWarnB, uInk;
varying vec3 vAt, vRest; varying vec2 vArmAt;
// Height of the top edge of the cloth, for a neckline from low (0) to chin (1).
float neckEdge(float neck, vec3 p) {
  float yn = mix(1.305, 1.5, neck), ax = abs(p.x);
  float rise = uVee > 0.5 ? ax / 0.088 * (1.475 - yn) : pow(ax / 0.094, 2.6) * 0.16;
  float high = clamp((neck - 0.6) / 0.12, 0.0, 1.0);
  float front = mix(min(yn + rise, 1.475), yn, high), back = mix(1.455, max(1.462, yn), high);
  return mix(front, back, smoothstep(0.0, 1.0, (0.012 - p.z) / 0.057));
}`;

/** Light from the studio reaches into folds and under arms only as far as Blender said it does. */
const SHADE = {
  vertex: ["#include <common>", "#include <common>\nattribute float aShade; varying float vShade; varying vec3 vHair;"], begin: "vShade = aShade; vHair = position;",
  fragment: "varying float vShade; varying vec3 vHair;",
  light: (deep: string) => `#include <aomap_fragment>\nfloat shade = clamp(vShade, 0.0, 1.0); vec3 fall = ${deep}; reflectedLight.indirectDiffuse *= fall; reflectedLight.indirectSpecular *= fall; reflectedLight.directDiffuse *= mix(vec3(1.0), fall, 0.55); reflectedLight.directSpecular *= mix(1.0, shade, 0.7);`,
} as const;

interface Recipe {
  key: string; uniforms?: Uniforms; cut?: boolean; swing?: boolean;
  /** `lid` turns with a blink, `eye` with a glance. */
  face?: "lid" | "eye";
  /** Metres to push a point along its normal. */
  offset?: string;
  /** Metres to the nearest cut edge: below zero is cut away. */
  edge?: string;
  colour?: string; glow?: string; deep?: string;
}

const FACE = /* glsl */ `
#ifdef LIDS
attribute float aLid;
#endif
uniform float uShut; uniform vec3 uAcross, uEyes[2]; uniform mat3 uGlance;
vec3 turned(vec3 v, float a) { return v * cos(a) + cross(uAcross, v) * sin(a) + uAcross * dot(uAcross, v) * (1.0 - cos(a)); }`;

/** Adds our cutting, shading and motion to a standard three.js material. */
function tailor(m: MeshStandardMaterial, r: Recipe) {
  // Cut edges are smoothed by coverage. Alpha only ever grows, so what lies behind an edge stays solid on our clear canvas.
  if (r.face === "lid") m.defines = { ...m.defines, LIDS: "" };
  if (r.edge) { m.alphaToCoverage = true; m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = ZeroFactor; m.blendSrcAlpha = OneFactor; m.blendDstAlpha = OneFactor; m.blendEquationAlpha = MaxEquation; }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, r.uniforms);
    const head = `${r.cut ? SHARED : ""}`;
    s.vertexShader = s.vertexShader
      .replace(SHADE.vertex[0], `${SHADE.vertex[1]}\n${r.cut ? "attribute vec2 aArm; attribute vec3 aRest;" : ""}\n${head}\n${r.swing ? PLACE : ""}\n${r.face ? FACE : ""}`)
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n${r.swing ? `float twist; vec2 lean; vec3 moved = place(position, twist, lean);
        objectNormal = normalize(objectNormal + vec3(0.0, dot(lean, objectNormal.xz), 0.0)); { float c = cos(twist), s = sin(twist); objectNormal = vec3(objectNormal.x * c + objectNormal.z * s, objectNormal.y, objectNormal.z * c - objectNormal.x * s); }` : ""}\n${r.face === "lid" ? "objectNormal = turned(objectNormal, aLid * uShut);" : r.face === "eye" ? "objectNormal = uGlance * objectNormal;" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${SHADE.begin}\n${r.swing ? "transformed = moved;" : ""}\n${r.cut ? "vAt = position; vRest = aRest; vArmAt = aArm; bool arm = aArm.y > 0.5;" : ""}\n${r.face ? `vec3 middle = distance(position, uEyes[0]) < distance(position, uEyes[1]) ? uEyes[0] : uEyes[1]; transformed = middle + ${r.face === "lid" ? "turned(position - middle, aLid * uShut)" : "uGlance * (position - middle)"};` : ""}\n${r.offset ? `transformed += normal * (${r.offset});` : ""}`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${SHADE.fragment}\n${head}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${r.cut ? "bool arm = vArmAt.y > 0.5; float t = vArmAt.x;" : ""}\n${r.edge ? `float edge = ${r.edge}; diffuseColor.a = clamp(edge / max(fwidth(edge), 1e-5) + 0.5, 0.0, 1.0); if (diffuseColor.a <= 0.0) discard;
        // A turned hem: a soft fold at the edge and a row of stitching above it.
        diffuseColor.rgb *= mix(0.74, 1.0, smoothstep(0.0, 0.0035, edge)); diffuseColor.rgb *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.0012, abs(edge - 0.013)));` : ""}\n${r.colour ?? ""}`)
      .replace("#include <aomap_fragment>", SHADE.light(r.deep ?? "vec3(shade)"))
      .replace("#include <opaque_fragment>", `${r.glow ?? ""}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `coverline-${r.key}`;
  return m;
}

const FACING = "float facing = saturate(dot(normalize(vViewPosition), normal));";
/** The chalk line itself, drawn where this person put it. */
const CHALK = `float chalk = abs(vRest.y - neckEdge(uLine.z, vRest)); chalk = arm || vRest.z < -0.03 ? 0.0 : (1.0 - smoothstep(0.0015, 0.0015 + fwidth(vRest.y) * 1.2, chalk)) * uDraw; diffuseColor.rgb = mix(diffuseColor.rgb, uInk, chalk);`;

/** The painted face. It shades and blinks like the rest of her skin. */
export const face = (map: Texture, u: Uniforms) => tailor(new MeshStandardMaterial({ map, roughness: 0.5 }), {
  // Hair and scarf shade a face only a little here: a portrait is lit from the front.
  key: "face", uniforms: u, face: "lid", deep: "mix(vec3(1.0), vec3(pow(shade, 0.86), shade, pow(shade, 1.07)), 0.62)",
  glow: `${FACING} outgoingLight += diffuseColor.rgb * vec3(0.20, 0.10, 0.08) * pow(1.0 - facing, 2.2);`,
});
export const eye = (map: Texture, u: Uniforms) => tailor(new MeshStandardMaterial({ map, roughness: 0.07, envMapIntensity: 1.5 }), {
  key: "eye", uniforms: u, face: "eye",
  // A window reflected high in each eye. Small as it is, it's what makes a face look back at you.
  glow: `vec3 look = reflect(-normalize(vViewPosition), normal); float spark = smoothstep(0.982, 0.992, dot(look, normalize(vec3(-0.42, 0.62, 0.66)))); outgoingLight += vec3(spark * 0.95);`,
});
export const lash = (u: Uniforms) => tailor(new MeshStandardMaterial({ color: "#0d0807", roughness: 0.9, side: DoubleSide }), { key: "lash", uniforms: u, face: "lid" });
/** Hair: fine streaks along each lock, and the long bright band that light draws across them. */
export const hair = (colour: string, curly: boolean) => tailor(new MeshStandardMaterial({ color: colour, roughness: curly ? 0.78 : 0.56 }), {
  key: curly ? "curls" : "hair", deep: "vec3(shade * shade)",
  colour: curly ? "float strand = 0.0;" : `float strand = sin(atan(vHair.x + 0.02, vHair.z) * 260.0 + sin(vHair.y * 42.0) * 1.4) * 0.5 + sin(atan(vHair.x + 0.02, vHair.z) * 611.0 + vHair.y * 30.0) * 0.5; strand *= 1.0 - smoothstep(0.4, 1.2, fwidth(vHair.x) * 900.0); diffuseColor.rgb *= 1.0 + 0.30 * strand;`,
  glow: curly ? `${FACING} outgoingLight += diffuseColor.rgb * 0.5 * pow(1.0 - facing, 2.0);`
    : `vec3 eyeward = normalize(vViewPosition), along = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz - normal * dot((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, normal) + 1e-4), halfway = normalize(eyeward + normalize((viewMatrix * vec4(-0.45, 0.72, 0.54, 0.0)).xyz)); float ta = dot(along, halfway) + 0.05 * strand; float band = pow(sqrt(max(0.0, 1.0 - ta * ta)), 90.0); outgoingLight += (diffuseColor.rgb * 1.5 + vec3(0.035)) * band * shade * max(0.0, dot(normal, halfway));`,
});

export function skin(colour: string, u: CutUniforms) {
  return tailor(new MeshStandardMaterial({ color: colour, roughness: 0.52 }), {
    key: "skin", uniforms: u, cut: true,
    // Tucked in under the cloth, so skin never shows through it.
    offset: "-0.0075 * max(aArm.y > 0.3 ? step(aArm.x, uArm - 0.02) * step(uStrap, 0.5) : 0.0, aArm.y < 0.6 ? step(aRest.y, neckEdge(uNeck, aRest) - 0.012) * step(0.9, position.y) : 0.0)",
    edge: "uFeet > 0.5 ? 0.13 - vAt.y : 1.0",
    colour: /* glsl */ `
      vec3 shows = vec3(
        arm ? step(uArm, t) * step(t, uLine.x) : 0.0,
        !arm && vAt.y < 0.9 ? step(vAt.y, uHem + 0.02) * step(uLine.y, vAt.y) : 0.0,
        arm || vRest.z < -0.02 || vAt.y < 0.9 ? 0.0 : step(neckEdge(uNeck, vRest), vRest.y) * step(vRest.y, neckEdge(uLine.z, vRest))) * uWarn;
      float warn = max(shows.x, max(shows.y, shows.z));
      float w = (vAt.x * (vAt.x > 0.0 ? 1.0 : -1.0) + vAt.y * 1.05 + vAt.z * 0.4) * 58.0, aa = fwidth(w);
      float stripe = smoothstep(0.46 - aa, 0.46 + aa, abs(fract(w) - 0.5) * 2.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(uWarnA, uWarnB, stripe), warn * 0.92);
      ${CHALK}`,
    // Blood under skin keeps shadows warm, and the edge catches the light.
    deep: "vec3(pow(shade, 0.86), shade, pow(shade, 1.07))",
    glow: `${FACING} outgoingLight += diffuseColor.rgb * vec3(0.20, 0.10, 0.08) * pow(1.0 - facing, 2.2);`,
  });
}

/** The skirt's own shadow has to move the way the skirt does. */
export function skirtShadow(swing: ReturnType<typeof swingUniform>) {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, swing); s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${PLACE}`).replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat twist; vec2 lean; transformed = place(position, twist, lean);"); };
  m.customProgramCacheKey = () => "coverline-skirt-shadow"; return m;
}

/** Crepe: dull face, soft light along every turned edge. */
const SHEEN = `${FACING} outgoingLight += (diffuseColor.rgb * 0.55 + vec3(0.018)) * pow(1.0 - facing, 2.6);`;
const DEEP = "mix(diffuseColor.rgb * 0.35, vec3(1.0), pow(shade, 1.25))";
const fabric = (colour: string) => new MeshStandardMaterial({ color: colour, roughness: 0.74, side: DoubleSide });

export const skirt = (colour: string, swing: ReturnType<typeof swingUniform>) => tailor(fabric(colour), { key: "skirt", uniforms: swing, swing: true, glow: SHEEN, deep: DEEP });
export const bodice = (colour: string, u: CutUniforms) => tailor(fabric(colour), {
  key: "bodice", uniforms: u, cut: true, glow: SHEEN.replace("pow(1.0 - facing, 2.6)", "pow(1.0 - facing, 2.6) * smoothstep(0.002, 0.02, edge)"), deep: DEEP, colour: CHALK,
  edge: `arm ? (uStrap > 0.5 ? -1.0 : (min(uArm, 0.985) - t) * 0.52) : min(vRest.y - ${(1.145 - 0.006).toFixed(3)}, uStrap > 0.5
    ? max(1.345 + 0.03 * smoothstep(0.03, 0.09, abs(vRest.x)) - vRest.y, min(0.0055 - abs(abs(vRest.x) - 0.083), 1.5 - vRest.y)) : neckEdge(uNeck, vRest) - vRest.y)`,
});
export const jacket = (colour: string, u: CutUniforms) => tailor(fabric(colour), {
  key: "jacket", uniforms: u, cut: true, glow: SHEEN.replace("pow(1.0 - facing, 2.6)", "pow(1.0 - facing, 2.6) * smoothstep(0.002, 0.02, edge)"), deep: DEEP,
  edge: "uJacket > 0.985 ? 1.0 : arm ? (uJacket * 1.02 - t) * 0.52 : vRest.y - mix(1.52, 1.03, uJacket)",
});
export const plain = (colour: string, roughness = 0.8) => new MeshStandardMaterial({ color: colour, roughness });
/** Shoes, hair and scarves: whole pieces that only need Blender's shading. */
export const whole = (colour: string, roughness: number, soft = false) => tailor(new MeshStandardMaterial({ color: colour, roughness, side: soft ? DoubleSide : FrontSide }), { key: soft ? "soft" : "whole", glow: soft ? SHEEN : "", deep: soft ? DEEP : "vec3(shade * shade)" });
