import { AdditiveBlending, Matrix4, NoBlending, ShaderMaterial, Vector3, type IUniform } from "three";
import type { SharedHoloUniforms } from "./holoMaterial";

/** Uniforms shared by the skin, skeleton and organ shaders of the human model. */
export interface AnatomyUniforms extends SharedHoloUniforms {
  uRoot: IUniform<Matrix4>;
  uRootInv: IUniform<Matrix4>;
  uBreath: IUniform<number>; // 0..1
  uBeat: IUniform<number>; // 0..1
  uDir: IUniform<number>;
  uSweep: IUniform<number>; // 0..1, fades the scan plane out between passes
  uHeart: IUniform<Vector3>;
  uHi: IUniform<number[]>; // highlight per body region
}

export type AnatomyPart = "skin" | "skeleton" | "organs";

/** Centre of the heart in model space (from the model build). */
const HEART = new Vector3(0.0142, 1.346, 0.0533);

export function createAnatomyUniforms(shared: SharedHoloUniforms): AnatomyUniforms {
  return {
    ...shared,
    uRoot: { value: new Matrix4() },
    uRootInv: { value: new Matrix4() },
    uBreath: { value: 0 },
    uBeat: { value: 0 },
    uDir: { value: 1 },
    uSweep: { value: 0 },
    uHeart: { value: HEART.clone() },
    uHi: { value: [0, 0, 0, 0, 0, 0] },
  };
}

const VERT = /* glsl */ `
  #include <common>
  #include <skinning_pars_vertex>
  attribute float _region;
  #ifdef PART_ORGANS
    attribute float _kind;
    varying float vKind;
  #endif
  uniform mat4 uRoot;
  uniform mat4 uRootInv;
  uniform float uBreath;
  uniform float uBeat;
  uniform vec3 uHeart;
  uniform float uHi[6];
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vLocal;
  varying float vY;
  varying float vHi;

  void main() {
    #include <skinbase_vertex>
    vec3 objectNormal = normal;
    #include <skinnormal_vertex>
    vec3 transformed = position;
    #include <skinning_vertex>

    // Work in the figure's own space so breathing is the same for skin, ribs and lungs.
    vec3 p = (uRootInv * modelMatrix * vec4(transformed, 1.0)).xyz;
    float side = 1.0 - smoothstep(0.15, 0.24, abs(p.x));
    float chest = exp(-pow((p.y - 1.31) / 0.12, 2.0)) * side;
    float belly = exp(-pow((p.y - 1.12) / 0.09, 2.0)) * side;
    p.x *= 1.0 + 0.028 * chest * uBreath;
    p.z += (p.z + 0.06) * (0.075 * chest + 0.04 * belly) * uBreath;
    p.y += 0.006 * chest * uBreath;

    #ifdef PART_ORGANS
      vKind = _kind;
      if (_kind < 0.5) p = uHeart + (p - uHeart) * (1.0 + 0.1 * uBeat);
    #endif

    vec4 world = uRoot * vec4(p, 1.0);
    vec4 mv = viewMatrix * world;
    vLocal = p;
    vY = world.y;
    vHi = uHi[int(_region + 0.5)];
    vN = normalize(normalMatrix * objectNormal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uReveal;
  uniform float uScanY;
  uniform float uGlow;
  uniform float uDir;
  uniform float uSweep;
  uniform float uBeat;
  uniform float uPrev;
  uniform float uNext;
  varying vec3 vN;
  varying vec3 vView;
  varying vec3 vLocal;
  varying float vY;
  varying float vHi;
  #ifdef PART_ORGANS
    varying float vKind;
  #endif

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float line(float v, float w) {
    float d = abs(fract(v - 0.5) - 0.5) / max(fwidth(v), 1e-4);
    return 1.0 - smoothstep(w, w + 1.0, d);
  }

  void main() {
    // Materialise: the edge breaks up into small cells instead of a hard cut.
    float cell = hash(floor(vLocal * 85.0));
    float edgeDist = uReveal - vY - cell * 0.09;
    if (edgeDist < 0.0) discard;

    // Which side of the scan plane this point is on decides which layer mix it shows.
    float done = smoothstep(-0.012, 0.012, (uScanY - vY) * uDir);
    float layer = mix(uPrev, uNext, done);
    if (layer < 0.015) discard;

    #ifdef DEPTH_ONLY
      gl_FragColor = vec4(0.0);
    #else
      vec3 n = normalize(vN);
      if (!gl_FrontFacing) n = -n;
      float facing = clamp(dot(n, normalize(vView)), 0.0, 1.0);
      float rim = pow(1.0 - facing, 2.6);
      float key = clamp(dot(n, normalize(vec3(-0.45, 0.75, 0.6))), 0.0, 1.0);
      float fill = clamp(dot(n, normalize(vec3(0.8, -0.1, 0.35))), 0.0, 1.0);

      float d = abs(vY - uScanY);
      float beam = exp(-d * 170.0) * uSweep;
      float halo = exp(-d * 17.0) * uSweep;
      float birth = exp(-edgeDist * 26.0);

      vec3 col;
      float a;

      #ifdef PART_SKIN
        vec3 deep = vec3(0.01, 0.20, 0.42);
        vec3 cyan = vec3(0.05, 0.72, 0.95);
        #ifdef WIRE
          col = vec3(0.25, 0.9, 1.0);
          a = (0.035 * layer + halo * 0.5 + birth * 0.9);
        #else
          float contour = line(vLocal.y * 90.0, 0.35);
          float trail = exp(-max((uScanY - vY) * uDir, 0.0) * 7.0) * done * uSweep;
          col = mix(deep, cyan, key * 0.75 + 0.1);
          float solid = 0.10 + 0.52 * key * key + 0.10 * fill;
          float solidity = smoothstep(0.3, 1.0, layer);
          a = solid * mix(0.05, 1.0, solidity) + rim * mix(0.42, 0.85, solidity);
          a += contour * (0.03 + 0.10 * solidity + 0.22 * trail);
          col = mix(col, vec3(0.3, 0.92, 1.0), clamp(rim + trail * 0.4, 0.0, 1.0));
        #endif
      #endif

      #ifdef PART_SKELETON
        col = mix(vec3(0.12, 0.42, 0.62), vec3(0.80, 0.97, 1.0), key * 0.85 + 0.12);
        a = (0.16 + 0.62 * key + 0.16 * fill + rim * 0.45) * layer;
      #endif

      #ifdef PART_ORGANS
        vec3 tone = vec3(0.95, 0.52, 0.26);                       // digestive, kidneys
        float extra = 0.0;
        if (vKind < 0.5) { tone = vec3(1.0, 0.13, 0.22); extra = uBeat * 0.55; }             // heart
        else if (vKind < 1.5) { tone = vec3(0.16, 0.62, 0.92); }                              // lungs
        else if (vKind < 2.5) { tone = vec3(0.92, 0.50, 0.86);                                // brain
          extra = 0.35 * pow(0.5 + 0.5 * sin(vLocal.z * 60.0 + vLocal.y * 40.0 - uTime * 4.0), 6.0); }
        else if (vKind < 3.5) { tone = vec3(1.0, 0.20, 0.30);                                 // vessels
          extra = 0.8 * pow(0.5 + 0.5 * sin(abs(vLocal.y - 1.35) * 38.0 - uTime * 7.5), 8.0); }
        col = tone * (0.35 + 0.75 * key + extra);
        a = (0.30 + 0.45 * key + rim * 0.5 + extra * 0.35) * layer;
        if (vKind > 0.5 && vKind < 1.5) a *= 0.5;
      #endif

      col = mix(col, vec3(1.0, 0.68, 0.18), vHi * 0.65);
      a += vHi * 0.14;
      #ifndef WIRE
        a += beam * 0.9 + halo * 0.10 + birth * 0.55;
        col = mix(col, vec3(0.75, 1.0, 1.0), clamp(beam + birth * 0.7, 0.0, 1.0));
      #endif
      a *= uGlow;
      gl_FragColor = vec4(col * a, a);
    #endif
  }
`;

export interface PartMaterials {
  depth: ShaderMaterial;
  color: ShaderMaterial;
  wire: ShaderMaterial | null;
  prev: IUniform<number>;
  next: IUniform<number>;
}

/**
 * Each part is drawn twice: a depth-only pass, then an additive colour pass that
 * only lights the nearest surface. That keeps the hologram glowing but solid,
 * instead of showing every overlapping triangle inside the body.
 */
export function createPartMaterials(shared: AnatomyUniforms, part: AnatomyPart): PartMaterials {
  const prev: IUniform<number> = { value: 0 };
  const next: IUniform<number> = { value: 0 };
  const uniforms = { ...shared, uPrev: prev, uNext: next };
  const define = `PART_${part.toUpperCase()}`;
  const base = { vertexShader: VERT, fragmentShader: FRAG, uniforms };

  const depth = new ShaderMaterial({ ...base, defines: { [define]: 1, DEPTH_ONLY: 1 }, transparent: true, blending: NoBlending, colorWrite: false, depthWrite: true });
  const color = new ShaderMaterial({ ...base, defines: { [define]: 1 }, transparent: true, blending: AdditiveBlending, depthWrite: false });
  const wire =
    part === "skin"
      ? new ShaderMaterial({ ...base, defines: { [define]: 1, WIRE: 1 }, transparent: true, blending: AdditiveBlending, depthWrite: false, wireframe: true })
      : null;
  return { depth, color, wire, prev, next };
}

