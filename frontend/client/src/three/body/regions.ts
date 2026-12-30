export type RegionId = "head" | "torso" | "armL" | "armR" | "legL" | "legR";

export interface RegionInfo {
  id: RegionId;
  label: string;
  /** Anchor for the coordinate indicator, in scene units (feet at y = 0). */
  anchor: [number, number, number];
}

/** The figure faces the viewer, so its own left side is at +x. */
export const REGIONS: RegionInfo[] = [
  { id: "head", label: "Cranial", anchor: [0.22, 1.7, 0] },
  { id: "torso", label: "Thoracic / Abdominal", anchor: [0.31, 1.33, 0] },
  { id: "armL", label: "Left Upper Limb", anchor: [0.56, 0.98, 0] },
  { id: "armR", label: "Right Upper Limb", anchor: [-0.56, 0.98, 0] },
  { id: "legL", label: "Left Lower Limb", anchor: [0.36, 0.42, 0] },
  { id: "legR", label: "Right Lower Limb", anchor: [-0.36, 0.42, 0] },
];

export const REGION_BY_ID = Object.fromEntries(REGIONS.map((r) => [r.id, r])) as Record<RegionId, RegionInfo>;
