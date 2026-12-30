# Body scan files

Only the animated 3D body scan. No logo, no page header, no other pages.
Folder paths match the WATCHER project, so each file goes in the same place.

- `frontend/client/public/models/human.glb`: body, skeleton and organs
- `frontend/client/src/three/body/`: animation, scan passes and shaders
- `frontend/client/src/components/confidential/ScannerPanel.tsx` and `.css`: the panel and layer buttons

`HumanBody.tsx` replaces `GlbBody.tsx`, which is no longer used.

This branch can't run or build by itself. It needs the rest of the project.

Keep the "Anatomy: BodyParts3D, (c) DBCLS, CC BY 4.0" credit in the panel. The
licence for the skeleton and organs requires it.
