import { useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { MathUtils, type Bone, type Group, type Object3D, type SkinnedMesh, SkinnedMesh as SkinnedMeshImpl } from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { SharedHoloUniforms } from "./holoMaterial";
import { createAnatomyUniforms, createPartMaterials, type AnatomyPart, type PartMaterials } from "./scanMaterial";
import type { ScanState } from "./scanProgram";
import type { RegionId } from "./regions";

export const BODY_MODEL_URL = "/models/human.glb";

/** Order matches the `_region` vertex attribute in the model. */
const REGION_ORDER: RegionId[] = ["head", "torso", "armL", "armR", "legL", "legR"];
/** Back to front: organs, then bones, then skin. Depth is cleared between them so inner layers show through. */
const PARTS: AnatomyPart[] = ["organs", "skeleton", "skin"];

/** Simple invisible shapes used for hover and tap, so picking never has to test the detailed mesh. */
const HIT_AREAS: { region: RegionId; pos: [number, number, number]; size: [number, number]; tilt?: number }[] = [
  { region: "head", pos: [0, 1.68, 0.04], size: [0.115, 0.06] },
  { region: "torso", pos: [0, 1.21, 0.01], size: [0.165, 0.34] },
  { region: "armL", pos: [0.3, 1.1, 0.03], size: [0.07, 0.62], tilt: 0.17 },
  { region: "armR", pos: [-0.3, 1.1, 0.03], size: [0.07, 0.62], tilt: -0.17 },
  { region: "legL", pos: [0.13, 0.47, 0.02], size: [0.095, 0.72] },
  { region: "legR", pos: [-0.13, 0.47, 0.02], size: [0.095, 0.72] },
];

export interface HumanBodyProps {
  shared: SharedHoloUniforms;
  scan: { current: ScanState };
  hovered: RegionId | null;
  selected: RegionId | null;
  reducedMotion: boolean;
  onHover: (r: RegionId | null) => void;
  onSelect: (r: RegionId) => void;
  /** Called once the model is in the scene, so the build-up animation can wait for it. */
  onReady: () => void;
}

/** Two quick pulses then a rest, like a real heartbeat. Returns 0..1. */
function heartbeat(t: number) {
  const p = (t * 1.12) % 1;
  const bump = (c: number, w: number) => Math.exp(-(((p - c) / w) ** 2));
  return Math.min(1, bump(0.12, 0.055) + 0.6 * bump(0.33, 0.07));
}

export function HumanBody({ shared, scan, hovered, selected, reducedMotion, onHover, onSelect, onReady }: HumanBodyProps) {
  const { scene } = useGLTF(BODY_MODEL_URL, false, true); // meshopt-compressed, no Draco
  const root = useRef<Group>(null);
  const armsOpen = useRef(0);

  const { model, bones, meshes, uniforms, mats } = useMemo(() => {
    const model = cloneSkinned(scene) as Object3D;
    const uniforms = createAnatomyUniforms(shared);
    const mats = {} as Record<AnatomyPart, PartMaterials>;
    const meshes = {} as Record<AnatomyPart, SkinnedMesh[]>;
    const bones: Record<string, Bone> = {};

    PARTS.forEach((part, i) => {
      let source: SkinnedMesh | undefined;
      model.traverse((o) => {
        if ((o as SkinnedMesh).isSkinnedMesh && o.name === part) source = o as SkinnedMesh;
      });
      if (!source) throw new Error(`human.glb is missing the "${part}" mesh`);
      const src = source;
      const m = createPartMaterials(uniforms, part);
      mats[part] = m;

      const prepare = (mesh: SkinnedMesh, order: number) => {
        mesh.renderOrder = order;
        mesh.frustumCulled = false; // the shader moves vertices after skinning
        mesh.raycast = () => undefined;
        return mesh;
      };
      const layer = (material: PartMaterials["color"], order: number) => {
        const copy = new SkinnedMeshImpl(src.geometry, material);
        copy.position.copy(src.position);
        copy.quaternion.copy(src.quaternion);
        copy.scale.copy(src.scale);
        copy.bind(src.skeleton, src.bindMatrix);
        src.parent?.add(copy);
        return prepare(copy, order);
      };

      src.material = m.depth;
      prepare(src, 10 + i * 10);
      src.onBeforeRender = (renderer) => renderer.clearDepth();
      meshes[part] = [src, layer(m.color, 11 + i * 10)];
      if (m.wire) meshes[part].push(layer(m.wire, 12 + i * 10));
      if (part === "skin") src.skeleton.bones.forEach((b) => (bones[b.name] = b));
    });
    return { model, bones, meshes, uniforms, mats };
  }, [scene, shared]);

  useEffect(onReady, [onReady]);

  const rest = useMemo(() => bones.root.position.clone(), [bones]);

  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => [m.depth, m.color, m.wire].forEach((x) => x?.dispose()));
    },
    [mats],
  );

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = clock.elapsedTime;
    const s = scan.current;

    if (root.current) {
      root.current.updateWorldMatrix(true, false);
      uniforms.uRoot.value.copy(root.current.matrixWorld);
      uniforms.uRootInv.value.copy(root.current.matrixWorld).invert();
    }
    uniforms.uDir.value = s.dir;
    uniforms.uSweep.value = MathUtils.damp(uniforms.uSweep.value, s.sweeping && !reducedMotion ? 1 : 0, 6, dt);
    for (const part of PARTS) {
      mats[part].prev.value = s.prev[part];
      mats[part].next.value = s.next[part];
      const visible = s.prev[part] > 0.01 || s.next[part] > 0.01;
      for (const m of meshes[part]) m.visible = visible;
    }
    REGION_ORDER.forEach((id, i) => {
      const hi = uniforms.uHi.value;
      hi[i] = MathUtils.damp(hi[i], id === selected || id === hovered ? 1 : 0, 8, dt);
    });

    if (reducedMotion) return;

    // Breathing: quicker in, slower out, short pause.
    const cycle = (t % 4.4) / 4.4;
    const breath = cycle < 0.4 ? 0.5 - 0.5 * Math.cos((cycle / 0.4) * Math.PI) : cycle < 0.9 ? 0.5 + 0.5 * Math.cos(((cycle - 0.4) / 0.5) * Math.PI) : 0;
    uniforms.uBreath.value = breath;
    uniforms.uBeat.value = heartbeat(t);

    // The arms lift away from the body while the plane is moving, then settle.
    armsOpen.current = MathUtils.damp(armsOpen.current, s.sweeping ? 1 : 0, 1.6, dt);
    const open = armsOpen.current;
    const sway = Math.sin(t * 0.55);
    const slow = Math.sin(t * 0.31 + 1.1);

    const shift = sway * 0.008;
    bones.root.position.set(rest.x + shift, rest.y - Math.abs(shift) * 0.12, rest.z);
    bones.root.rotation.z = -sway * 0.006;
    bones.spine.rotation.set(0.006 * slow, 0.025 * slow, sway * 0.012);
    bones.chest.rotation.set(-0.022 * breath, 0.02 * slow, sway * 0.006);
    bones.neck.rotation.set(0.012 * breath, 0.05 * Math.sin(t * 0.23), -sway * 0.008);
    bones.head.rotation.set(0.03 * Math.sin(t * 0.37) - 0.02 * open, 0.1 * Math.sin(t * 0.23 + 0.4), 0.012 * slow);

    for (const [side, g] of [["L", 1], ["R", -1]] as const) {
      const lag = Math.sin(t * 0.55 + (g > 0 ? 0.5 : 1.4));
      bones[`clav_${side}`].rotation.z = g * (0.03 * breath + 0.03 * open);
      bones[`uarm_${side}`].rotation.set(-0.02 * lag, 0, g * (0.015 + 0.02 * lag + 0.26 * open));
      bones[`farm_${side}`].rotation.set(-0.05 - 0.03 * lag - 0.06 * open, 0, g * 0.04 * open);
      bones[`hand_${side}`].rotation.set(0.02 * lag, 0, g * (-0.03 + 0.06 * open));
      bones[`fing_${side}`].rotation.z = g * (-0.16 + 0.05 * lag + 0.16 * open);
      bones[`thumb_${side}`].rotation.x = 0.04 * lag;
      // Legs counter the hip shift so the feet stay planted.
      const lean = -shift / 0.89;
      bones[`thigh_${side}`].rotation.z = lean - bones.root.rotation.z;
      bones[`foot_${side}`].rotation.z = -lean;
    }
  });

  const over = (region: RegionId) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onHover(region);
    document.body.style.cursor = "pointer";
  };
  const out = () => {
    onHover(null);
    document.body.style.cursor = "";
  };

  return (
    <group ref={root}>
      <primitive object={model} />
      {HIT_AREAS.map((h) => (
        <mesh
          key={h.region}
          visible={false}
          position={h.pos}
          rotation={[0, 0, h.tilt ?? 0]}
          onPointerOver={over(h.region)}
          onPointerOut={out}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(h.region);
          }}
        >
          <capsuleGeometry args={[h.size[0], h.size[1], 4, 10]} />
        </mesh>
      ))}
    </group>
  );
}

useGLTF.preload(BODY_MODEL_URL, false, true);
