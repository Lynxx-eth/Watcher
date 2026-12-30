# 3D models

`human.glb` is the figure used by the holographic scanner. It holds one rig and
three skinned meshes: `skin`, `skeleton` (241 separate bones) and `organs`.

If the file is missing or fails to load, the scanner falls back to the simple
figure built in code (`src/three/body/ProceduralBody.tsx`).

## Sources and licences

- **Body and rig:** MakeHuman base mesh, released as CC0.
  https://github.com/makehumancommunity/makehuman
- **Skeleton and organs:** "BodyParts3D, (c) The Database Center for Life Science
  licensed under CC Attribution 4.0 International". Simplified, posed and fitted
  to the body for this project.
  https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html

The BodyParts3D licence requires credit. The scanner shows it next to the layer
controls: keep that line if you change the design.

## Data in the mesh

- `_REGION`: 0 head, 1 torso, 2 left arm, 3 right arm, 4 left leg, 5 right leg
- `_KIND` (organs only): 0 heart, 1 lungs, 2 brain, 3 blood vessels, 4 other
