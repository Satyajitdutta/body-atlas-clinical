# Third-Party 3D Anatomy Attribution & Licenses

BodyAtlas India CDSS uses real, open-source anatomical 3D meshes served 100% locally (offline):

1. **Skin & Internal Organ Meshes** (`src/public/models/anatomy-skin.glb`, `src/public/models/anatomy-organs.glb`)
   - **Source:** **BodyParts3D**, © **The Database Center for Life Science (DBCLS), Japan**
   - **License:** [CC BY-SA 2.1 JP](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en)
   - **Packaging:** Draco-compressed glTF assets obtained via `s775221657-ship-it/human-body-simulator` (with Foundational Model of Anatomy `FMA` IDs preserved).

2. **Muscular & Skeletal System Meshes** (`src/public/models/body-zanatomy.glb` — 557 muscles + 269 bones)
   - **Source:** **Z-Anatomy** (optimized browser Draco export via `hpfrei/body-anatomy-3d-viewer`)
   - **License:** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode)

3. **Backup Skeleton Asset** (`src/public/models/overview-skeleton.glb`)
   - **Source:** **Open3Dmodel** (Open Anatomy lineage, [anatomytool.org/open3dmodel-create](https://anatomytool.org/open3dmodel-create))
   - **License:** [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode)

4. **Clinical Disclaimer**
   - All 3D anatomical views, slice planes, and pain pins are illustrative educational & clinician-communication tools — **not** patient-specific diagnostic scans.
