import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { MathUtils, type Group, type IUniform } from "three";
import { createScanProgram, SCAN_LAYERS, type ScanLayer, type ScanState } from "./scanProgram";
import { createSharedUniforms } from "./holoMaterial";
import { ProceduralBody } from "./ProceduralBody";
import { HumanBody } from "./HumanBody";
import { ScanPlatform } from "./ScanPlatform";
import { REGIONS, type RegionId } from "./regions";

/**
 * Load sequence stages (driven by the parent so the HTML HUD stays in sync):
 * 0 dark · 1 initialising · 2 platform online · 3 materialising · 4 illuminated · 5 panels · 6 scan initialised
 */
export interface BodySceneProps {
  stage: number;
  reducedMotion: boolean;
  useGlb: boolean;
  selected: RegionId | null;
  onSelect: (r: RegionId | null) => void;
  onHover?: (r: RegionId | null) => void;
  /** Keep rescanning one layer instead of cycling through all of them. */
  lockedLayer: ScanLayer | null;
  onLayer: (layer: ScanLayer) => void;
  /** Stop rendering (e.g. while the brain view is in front) without losing state. */
  paused?: boolean;
}

const REVEAL_SECONDS = 2.6;
const TOP = 1.86;

class ModelBoundary extends Component<{ fallback: ReactNode; onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function Rig({ stage, reducedMotion, useGlb, selected, onSelect, onHover, lockedLayer, onLayer }: BodySceneProps) {
  const shared = useMemo(createSharedUniforms, []);
  const highlights = useMemo(
    () => Object.fromEntries(REGIONS.map((r) => [r.id, { value: 0 }])) as Record<RegionId, IUniform<number>>,
    [],
  );
  const program = useMemo(() => createScanProgram(onLayer), [onLayer]);
  const scan = useRef<ScanState>({ prev: SCAN_LAYERS[0].mix, next: SCAN_LAYERS[0].mix, y: -1, dir: 1, sweeping: false });
  const labels = useRef<(HTMLDivElement | null)[]>([]);
  const power = useRef(0);
  const scanY = useRef(0);
  const revealT = useRef(0);
  const ready = useRef(false);
  const swing = useRef(0);
  const onReady = useCallback(() => {
    ready.current = true;
  }, []);
  const spin = useRef<Group>(null);
  const [hovered, setHovered] = useState<RegionId | null>(null);
  const [dragging, setDragging] = useState(false);

  // Without motion there is no sweep: show the chosen layer, or everything at once.
  const still = SCAN_LAYERS.find((l) => l.id === lockedLayer) ?? SCAN_LAYERS[SCAN_LAYERS.length - 1];
  useEffect(() => {
    if (reducedMotion) onLayer(still.id);
  }, [reducedMotion, still.id, onLayer]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.1); // no jumps after the tab was in the background
    const t = clock.elapsedTime;
    shared.uTime.value = t;

    if (reducedMotion) {
      power.current = stage >= 2 ? 1 : 0;
      shared.uReveal.value = stage >= 3 ? TOP + 0.2 : -0.1;
      shared.uGlow.value = stage >= 4 ? 1 : stage >= 3 ? 0.6 : 0;
      shared.uScanY.value = -1; // no moving band
      scanY.current = -1;
      scan.current = { prev: still.mix, next: still.mix, y: -1, dir: 1, sweeping: false };
    } else {
      power.current = MathUtils.damp(power.current, stage >= 2 ? 1 : 0, 2.2, dt);
      if (stage >= 3 && (ready.current || !useGlb)) revealT.current = Math.min(1, revealT.current + dt / REVEAL_SECONDS);
      shared.uReveal.value = stage >= 3 ? -0.05 + revealT.current * (TOP + 0.25) : -0.1;
      shared.uGlow.value = MathUtils.damp(shared.uGlow.value, stage >= 4 ? 1 : stage >= 3 ? 0.55 : 0, 2.5, dt);
      // Scan band: rides the materialise edge, then sweeps up and down.
      // Ride the materialise edge first, then run the layer-by-layer scan.
      if (stage < 3) scanY.current = -1;
      else if (revealT.current < 1) scanY.current = shared.uReveal.value;
      else if (useGlb && stage >= 5) {
        scan.current = program.step(dt, lockedLayer);
        scanY.current = scan.current.y;
      } else scanY.current = useGlb ? TOP + 0.2 : 0.95 + Math.sin(t * 0.55) * 0.9;
      shared.uScanY.value = scanY.current;
      // Swing from side to side so the front of the body is never out of view for long.
      if (spin.current && stage >= 4 && !dragging && !selected) {
        swing.current += dt;
        spin.current.rotation.y = Math.sin(swing.current * 0.42) * 0.95;
      }
    }

    for (const r of REGIONS) {
      const target = r.id === selected || r.id === hovered ? 1 : 0;
      highlights[r.id].value = MathUtils.damp(highlights[r.id].value, target, 8, dt);
    }
    // Side labels turn with the body and fade out while it is edge-on.
    const face = Math.cos(spin.current?.rotation.y ?? 0);
    const fade = String(MathUtils.smoothstep(Math.abs(face), 0.45, 0.8));
    labels.current.forEach((el, i) => {
      if (!el) return;
      el.style.opacity = fade;
      el.dataset.side = REGIONS[i].anchor[0] * face >= 0 ? "right" : "left";
    });
  });

  const hover = (r: RegionId | null) => {
    setHovered(r);
    onHover?.(r);
  };
  const interactive = stage >= 4;
  const procedural = (
    <ProceduralBody shared={shared} highlights={highlights} onHover={interactive ? hover : () => undefined} onSelect={interactive ? onSelect : () => undefined} />
  );

  return (
    <>
      <ScanPlatform power={power} scanY={scanY} animate={!reducedMotion} />
      <group ref={spin}>
        {useGlb ? (
          <ModelBoundary fallback={procedural} onFail={onReady}>
            <Suspense fallback={null}>
              <HumanBody onReady={onReady} shared={shared} scan={scan} hovered={hovered} selected={selected} reducedMotion={reducedMotion} onHover={interactive ? hover : () => undefined} onSelect={interactive ? onSelect : () => undefined} />
            </Suspense>
          </ModelBoundary>
        ) : (
          procedural
        )}
        {/* Coordinate indicators, attached to the figure so left and right stay correct as it turns */}
        {stage >= 5 &&
          REGIONS.map((r, i) => (
            <Html key={r.id} position={r.anchor} zIndexRange={[10, 0]} style={{ pointerEvents: "none" }}>
              <div ref={(el) => void (labels.current[i] = el)} className="scan-tag" data-side={r.anchor[0] >= 0 ? "right" : "left"}>
                <div className={`scan-coord${r.id === selected || r.id === hovered ? " is-on" : ""}`}>
                  <span>{r.anchor[1].toFixed(2)}</span>
                  <small>{r.label}</small>
                </div>
              </div>
            </Html>
          ))}
      </group>

      <OrbitControls
        target={[0, 0.95, 0]}
        enablePan={false}
        minDistance={1.6}
        maxDistance={5}
        minPolarAngle={Math.PI * 0.2}
        maxPolarAngle={Math.PI * 0.62}
        enableDamping
        onStart={() => setDragging(true)}
        onEnd={() => setDragging(false)}
      />
      <EffectComposer>
        <Bloom mipmapBlur luminanceThreshold={0.42} luminanceSmoothing={0.35} intensity={0.8} />
      </EffectComposer>
    </>
  );
}

export default function BodyScene(props: BodySceneProps) {
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ position: [0, 1.25, 3.4], fov: 38, near: 0.05, far: 50 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onPointerMissed={() => props.onSelect(null)}
      frameloop={props.paused ? "never" : "always"}
    >
      <Rig {...props} />
    </Canvas>
  );
}
