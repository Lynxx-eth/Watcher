/**
 * The scan programme: which anatomical layers are visible in each pass, and
 * how the scan plane sweeps from one pass to the next.
 */
export type ScanLayer = "surface" | "skeletal" | "organs" | "composite";

/** Visibility of each mesh, 0..1, while a layer is showing. */
export interface LayerMix {
  skin: number;
  skeleton: number;
  organs: number;
}

export const SCAN_LAYERS: { id: ScanLayer; label: string; mix: LayerMix }[] = [
  { id: "surface", label: "Surface", mix: { skin: 1, skeleton: 0, organs: 0 } },
  { id: "skeletal", label: "Skeletal", mix: { skin: 0.24, skeleton: 1, organs: 0 } },
  { id: "organs", label: "Organs", mix: { skin: 0.22, skeleton: 0.13, organs: 1 } },
  { id: "composite", label: "Composite", mix: { skin: 0.34, skeleton: 0.42, organs: 0.8 } },
];

export const SWEEP_SECONDS = 3.4;
export const HOLD_SECONDS = 2.8;

const TOP = 1.92;
const BOTTOM = -0.04;

export interface ScanState {
  prev: LayerMix;
  next: LayerMix;
  /** Height of the scan plane, in scene units. */
  y: number;
  /** +1 while sweeping up (below the plane is done), -1 while sweeping down. */
  dir: 1 | -1;
  sweeping: boolean;
}

/** Small state machine advanced once per frame. `locked` keeps rescanning one layer. */
export function createScanProgram(onLayer: (layer: ScanLayer) => void) {
  let from = 0;
  let to = 0;
  let t = 0;
  let dir: 1 | -1 = -1;
  let lock: number | null = null;
  let started = false;

  const begin = (index: number) => {
    from = to;
    to = index;
    t = 0;
    dir = dir === 1 ? -1 : 1;
    onLayer(SCAN_LAYERS[to].id);
  };

  return {
    step(dt: number, locked: ScanLayer | null): ScanState {
      const want = locked ? SCAN_LAYERS.findIndex((l) => l.id === locked) : null;
      if (!started) {
        started = true;
        onLayer(SCAN_LAYERS[to].id);
      }
      if (want !== lock) {
        lock = want;
        if (want !== null && want !== to) begin(want);
      }
      t += dt;
      if (t > SWEEP_SECONDS + HOLD_SECONDS) begin(lock ?? (to + 1) % SCAN_LAYERS.length);

      const k = Math.min(1, t / SWEEP_SECONDS);
      const eased = k * k * (3 - 2 * k);
      return {
        prev: SCAN_LAYERS[from].mix,
        next: SCAN_LAYERS[to].mix,
        y: dir === 1 ? BOTTOM + (TOP - BOTTOM) * eased : TOP - (TOP - BOTTOM) * eased,
        dir,
        sweeping: k < 1,
      };
    },
  };
}
