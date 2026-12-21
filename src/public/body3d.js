import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import gsap from 'gsap';

const STATUS_COLORS = {
  P0: 0xef4444,
  P1: 0xf97316,
  P2: 0xf59e0b,
  P3: 0x38bdf8,
  ok: 0x14b8a6,
};

// Realistic medical-atlas PBR tissue palette (preserves organ realism instead of flat amber wash)
const ORGAN_PBR = {
  heart: { color: 0xa82032, roughness: 0.28, clearcoat: 0.62, opacity: 0.98 },
  liver: { color: 0x7b3326, roughness: 0.26, clearcoat: 0.58, opacity: 0.98 },
  lungs: { color: 0x8ea9be, roughness: 0.48, clearcoat: 0.22, opacity: 0.72 },
  kidneys: { color: 0x6e2b33, roughness: 0.3, clearcoat: 0.5, opacity: 0.98 },
  stomach: { color: 0xb97c68, roughness: 0.42, clearcoat: 0.28, opacity: 0.86 },
  intestines: { color: 0xbd9480, roughness: 0.48, clearcoat: 0.2, opacity: 0.8 },
  brain: { color: 0xd9b8a8, roughness: 0.45, clearcoat: 0.22, opacity: 0.88 },
  pancreas: { color: 0xc89a64, roughness: 0.44, clearcoat: 0.22, opacity: 0.96 },
  thyroid: { color: 0xb05363, roughness: 0.36, clearcoat: 0.38, opacity: 0.96 },
};

// Registration constants matching BodyParts3D source frame
const SKIN_BOUNDS = {
  min: { x: -1.33905, y: -3.534865, z: -0.187946 },
  max: { x: 1.33396, y: 3.18329, z: 0.971386 },
};
const RUNTIME_FLOOR_Y = -3.48;
const RUNTIME_HEIGHT = SKIN_BOUNDS.max.y - SKIN_BOUNDS.min.y; // 6.718
const SOURCE_TRANSLATE_Y = RUNTIME_FLOOR_Y - SKIN_BOUNDS.min.y;
const DEPTH_REFERENCE = 0.4;
const SCENE_SCALE = 0.62;

// World-space slicing bounds (after SCENE_SCALE)
const SLICE_BOUNDS = {
  axial: { min: -2.18, max: 2.02 },    // Y: feet -> crown
  coronal: { min: -0.25, max: 0.68 },  // Z: back -> front
  sagittal: { min: -0.88, max: 0.88 }, // X: right -> left
};

const PIN_LABELS = {
  brain: 'Brain / Neuro',
  thyroid: 'ENT & Thyroid',
  heart: 'Heart & BP',
  lungs: 'Lungs',
  liver: 'Liver',
  stomach: 'Stomach & GI',
  pancreas: 'Metabolic',
  kidneys: 'Kidneys',
};

const LAYER_DEFAULTS = {
  skin: 0.14,
  muscles: 0.0, // Toggle/slide up to peel Z-Anatomy muscles! (Default Deep Clinical Preset lets user see organs immediately)
  skeleton: 0.52,
  organs: 0.96,
  vessels: 0.48,
};

function prettifyAnatomyName(raw = '') {
  return String(raw)
    .replace(/__FMA\d+/i, '')
    .replace(/\.001$/, ' (R)')
    .replace(/\.002$/, ' (L)')
    .replace(/\.003$/, '')
    .replace(/\.r\.?$/i, ' (R)')
    .replace(/\.l$/i, ' (L)')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

export class BodyAtlas3D {
  constructor({
    container,
    fallbackContainer,
    labelsContainer,
    onSelectOrgan,
    onHoverStructure,
    onPeelChange,
    onPinpointRequest,
    onSelectPainPin,
  }) {
    this.container = container;
    this.fallbackContainer = fallbackContainer;
    this.labelsContainer = labelsContainer;
    this.onSelectOrgan = onSelectOrgan || (() => {});
    this.onHoverStructure = onHoverStructure || (() => {});
    this.onPeelChange = onPeelChange || (() => {});
    this.onPinpointRequest = onPinpointRequest || (() => {});
    this.onSelectPainPin = onSelectPainPin || (() => {});

    this.organStatus = {
      liver: 'ok', heart: 'ok', pancreas: 'ok', kidneys: 'ok', thyroid: 'ok', lungs: 'ok',
      blood: 'ok', gi: 'ok', ent: 'ok', neuro: 'ok', msk: 'ok', skin: 'ok', senior: 'ok',
    };
    this.selected = 'overview';
    this.isolated = false;
    this.paused = false;
    this.bpm = 72;
    this.toolMode = 'explore'; // 'explore' | 'peel' | 'pinpoint'
    this.useFallback = false;
    this.modelReady = false;
    this.showLabels = true;

    this.layerOpacity = { ...LAYER_DEFAULTS };
    this.layerMaterials = { skin: [], muscles: [], skeleton: [], organs: [], vessels: [] };
    this.organGroups = {};
    this.statusHalos = {};
    this.pinAnchors = {};
    this.pins = {};
    this.groups = {};
    this.pickables = [];
    this.peeledStack = [];

    // Pain pin 3D markers
    this.painPinData = [];
    this.painPinMeshes = new Map();
    this.painPinElements = new Map();

    // Real-time 3-Axis WebGL Clipping Planes (normals point toward kept side)
    this.sliceValues = { axial: 1.0, coronal: 1.0, sagittal: 1.0 };
    this.planeAxial = new THREE.Plane(new THREE.Vector3(0, -1, 0), 10);
    this.planeCoronal = new THREE.Plane(new THREE.Vector3(0, 0, -1), 10);
    this.planeSagittal = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 10);
    this.clippingPlanes = [this.planeAxial, this.planeCoronal, this.planeSagittal];

    this.init();
  }

  init() {
    try {
      const w = this.container.clientWidth || 640;
      const h = this.container.clientHeight || 520;

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(35, w / h, 0.04, 100);
      this.camera.position.set(0.58, 0.62, 4.9);

      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.localClippingEnabled = true;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.15;
      this.container.innerHTML = '';
      this.container.appendChild(this.renderer.domElement);

      // Photorealistic PBR Image-Based Lighting (RoomEnvironment)
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.65;
      pmrem.dispose();

      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
      this.controls.target.set(0, 0.35, 0.14);
      this.controls.minDistance = 0.65;
      this.controls.maxDistance = 10.5;
      this.controls.maxPolarAngle = Math.PI * 0.88;
      this.controls.update();

      this.setupLights();
      this.buildLabEnvironment();
      this.buildSliceGuides();

      this.bodyRoot = new THREE.Group();
      this.bodyRoot.scale.setScalar(SCENE_SCALE);
      this.scene.add(this.bodyRoot);

      this.painPinGroup = new THREE.Group();
      this.scene.add(this.painPinGroup);

      this.groups.skin = new THREE.Group();
      this.groups.muscles = new THREE.Group();
      this.groups.skeleton = new THREE.Group();
      this.groups.organs = new THREE.Group();
      this.groups.vessels = new THREE.Group();
      this.bodyRoot.add(this.groups.skin, this.groups.muscles, this.groups.skeleton, this.groups.organs, this.groups.vessels);

      this.buildVessels();
      this.buildPins();
      this.bindInteractions();
      this.addAttributionBadge();

      this.loadingBanner = document.createElement('div');
      this.loadingBanner.className = 'loading-3d-banner';
      this.loadingBanner.textContent = 'Loading Z-Anatomy (826 meshes) + BodyParts3D organs...';
      this.container.appendChild(this.loadingBanner);

      this.clock = new THREE.Clock();
      this.animate();
      window.addEventListener('resize', () => this.handleResize());

      this.loadAllModels();
    } catch (err) {
      console.warn('WebGL unavailable:', err);
      this.activate2DFallback();
    }
  }

  setupLights() {
    this.scene.add(new THREE.HemisphereLight(0xcbe8ff, 0x0b1628, 0.72));

    const key = new THREE.DirectionalLight(0xfff7ed, 1.75);
    key.position.set(3.2, 5.4, 4.6);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rim.position.set(-4.2, 2.6, -3.4);
    this.scene.add(rim);

    const fill = new THREE.DirectionalLight(0x93c5fd, 0.58);
    fill.position.set(-2.5, -1.2, 3.0);
    this.scene.add(fill);
  }

  buildLabEnvironment() {
    const env = new THREE.Group();
    const floorY = RUNTIME_FLOOR_Y * SCENE_SCALE - 0.02;
    [0.9, 1.35, 1.85].forEach((r, idx) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.01, r, 72),
        new THREE.MeshBasicMaterial({
          color: idx === 1 ? 0x2dd4bf : 0x0ea5e9,
          transparent: true,
          opacity: idx === 1 ? 0.3 : 0.12,
          side: THREE.DoubleSide,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = floorY;
      env.add(ring);
    });

    this.scanRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.005, 8, 72),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.25 }),
    );
    this.scanRing.rotation.x = Math.PI / 2;
    this.scanRing.position.y = 0.25;
    env.add(this.scanRing);
    this.scene.add(env);
  }

  buildSliceGuides() {
    const makeGuide = (w, h, color) => {
      const geo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, h));
      const line = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 }));
      line.visible = false;
      this.scene.add(line);
      return line;
    };
    this.guideAxial = makeGuide(1.75, 1.15, 0x2dd4bf);
    this.guideAxial.rotation.x = -Math.PI / 2;
    this.guideCoronal = makeGuide(1.75, 4.1, 0x38bdf8);
    this.guideSagittal = makeGuide(1.15, 4.1, 0xf59e0b);
    this.guideSagittal.rotation.y = Math.PI / 2;
  }

  attachClip(mat) {
    mat.clippingPlanes = this.clippingPlanes;
    mat.clipShadows = true;
    mat.side = THREE.DoubleSide;
    return mat;
  }

  buildVessels() {
    const artMat = this.attachClip(new THREE.MeshPhysicalMaterial({
      color: 0xc81e3b, emissive: 0x610b19, emissiveIntensity: 0.22,
      roughness: 0.34, clearcoat: 0.35, transparent: true, opacity: LAYER_DEFAULTS.vessels,
    }));
    const veinMat = this.attachClip(new THREE.MeshPhysicalMaterial({
      color: 0x2563eb, emissive: 0x102863, emissiveIntensity: 0.22,
      roughness: 0.36, clearcoat: 0.3, transparent: true, opacity: LAYER_DEFAULTS.vessels,
    }));
    this.layerMaterials.vessels.push(artMat, veinMat);

    const tube = (pts, r, mat, name) => {
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, r, 10, false), mat);
      mesh.userData = { layer: 'vessels', structureName: name, organId: 'heart' };
      this.pickables.push(mesh);
      return mesh;
    };

    this.groups.vessels.add(tube([[0.08, 1.55, 0.34], [0.06, 0.9, 0.25], [0.04, 0.05, 0.24], [-0.28, -0.85, 0.28]], 0.038, artMat, 'Descending Aorta & Left Iliac'));
    this.groups.vessels.add(tube([[0.04, 0.05, 0.24], [0.28, -0.85, 0.28]], 0.032, artMat, 'Right Common Iliac Artery'));
    this.groups.vessels.add(tube([[0.05, 1.75, 0.34], [-0.13, 2.38, 0.38], [-0.15, 2.75, 0.4]], 0.02, artMat, 'Left Carotid Artery'));
    this.groups.vessels.add(tube([[0.11, 1.75, 0.34], [0.14, 2.38, 0.38], [0.16, 2.75, 0.4]], 0.02, artMat, 'Right Carotid Artery'));
    this.groups.vessels.add(tube([[-0.12, 1.6, 0.36], [-0.1, 0.05, 0.28], [0.24, -0.85, 0.32]], 0.034, veinMat, 'Vena Cava'));
    [-1, 1].forEach((s) => {
      this.groups.vessels.add(tube([[0.06 * s, 1.72, 0.36], [0.36 * s, 1.98, 0.34], [0.64 * s, 1.48, 0.32], [0.76 * s, 0.45, 0.34]], 0.015, artMat, s > 0 ? 'Right Brachial Artery' : 'Left Brachial Artery'));
    });
  }

  async loadAllModels() {
    const draco = new DRACOLoader().setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/');
    const loader = new GLTFLoader().setDRACOLoader(draco);

    try {
      // Stage 1: Load BodyParts3D Skin + Realistic PBR Organs FIRST (< 1s!)
      const [skinGltf, organsGltf] = await Promise.all([
        loader.loadAsync('/models/anatomy-skin.glb'),
        loader.loadAsync('/models/anatomy-organs.glb'),
      ]);

      // 1. BodyParts3D Skin Surface (subtle translucent medical shell)
      const skinRoot = skinGltf.scene;
      skinRoot.position.y = SOURCE_TRANSLATE_Y;
      const skinMat = this.attachClip(new THREE.MeshPhysicalMaterial({
        color: 0x67b8e3, emissive: 0x0b3a5b, emissiveIntensity: 0.16,
        transparent: true, opacity: LAYER_DEFAULTS.skin, roughness: 0.32, metalness: 0.04,
        depthWrite: false, clearcoat: 0.3,
      }));
      this.layerMaterials.skin.push(skinMat);
      skinRoot.traverse((node) => {
        if (!node.isMesh) return;
        if (!node.geometry.getAttribute('normal')) node.geometry.computeVertexNormals();
        node.material = skinMat;
        node.userData = { layer: 'skin', structureName: 'Skin / Body Surface', organId: null };
        this.pickables.push(node);
      });
      this.groups.skin.add(skinRoot);

      // 2. BodyParts3D Internal Organs — Realistic Natural PBR Tissue Colors!
      const organsRoot = organsGltf.scene;
      organsRoot.position.y = SOURCE_TRANSLATE_Y;
      organsRoot.traverse((node) => {
        if (!node.isMesh) return;
        if (!node.geometry.getAttribute('normal')) node.geometry.computeVertexNormals();
        const match = (node.name || '').match(/^([a-z0-9-]+)__([A-Z]+\d+)$/i);
        const organId = match ? match[1].toLowerCase() : 'other';
        const pbr = ORGAN_PBR[organId] || { color: 0x94a3b8, roughness: 0.45, clearcoat: 0.15, opacity: 0.9 };

        const mat = this.attachClip(new THREE.MeshPhysicalMaterial({
          color: pbr.color, emissive: pbr.color, emissiveIntensity: 0.14,
          roughness: pbr.roughness, clearcoat: pbr.clearcoat, clearcoatRoughness: 0.3,
          transparent: true, opacity: pbr.opacity,
        }));
        node.material = mat;
        node.userData = { layer: 'organs', structureName: prettifyAnatomyName(node.name || organId), organId };

        if (!this.organGroups[organId]) {
          this.organGroups[organId] = { nodes: [], materials: [], baseColor: pbr.color, baseOpacity: pbr.opacity };
        }
        this.organGroups[organId].nodes.push(node);
        this.organGroups[organId].materials.push(mat);
        this.layerMaterials.organs.push(mat);
        this.pickables.push(node);
      });
      this.groups.organs.add(organsRoot);

      this.bodyRoot.updateMatrixWorld(true);
      this.addSupplementaryGland('thyroid', this.buildThyroidMesh());
      this.addSupplementaryGland('pancreas', this.buildPancreasMesh());

      this.bodyRoot.updateMatrixWorld(true);
      const pinOffsets = {
        brain: new THREE.Vector3(-0.62, -0.05, 0.12),
        thyroid: new THREE.Vector3(0.62, 0.08, 0.14),
        lungs: new THREE.Vector3(-0.76, 0.18, 0.18),
        heart: new THREE.Vector3(0.76, 0.08, 0.2),
        liver: new THREE.Vector3(-0.76, -0.02, 0.22),
        stomach: new THREE.Vector3(0.76, -0.14, 0.22),
        pancreas: new THREE.Vector3(-0.76, -0.28, 0.2),
        kidneys: new THREE.Vector3(0.76, -0.38, 0.16),
      };
      for (const [id, entry] of Object.entries(this.organGroups)) {
        const box = new THREE.Box3();
        entry.nodes.forEach((n) => box.expandByObject(n));
        entry.center = box.getCenter(new THREE.Vector3());
        entry.size = box.getSize(new THREE.Vector3());
        if (PIN_LABELS[id]) {
          this.pinAnchors[id] = entry.center.clone().add(pinOffsets[id] || new THREE.Vector3(0.65, 0, 0.15));
        }
      }

      this.modelReady = true;
      this.updateOrganStatuses(this.organStatus, this.bpm);
      this.syncPainPins(this.painPinData);
      this.focusSystem(this.selected || 'overview');
      if (this.loadingBanner) this.loadingBanner.textContent = 'Streaming Z-Anatomy (557 muscles + 269 bones)...';

      // Stage 2: Load Z-Anatomy 557 Muscles + 269 Bones progressively
      const zGltf = await loader.loadAsync('/models/body-zanatomy.glb');
      const zRoot = zGltf.scene;
      zRoot.updateMatrixWorld(true);
      const zBox = new THREE.Box3().setFromObject(zRoot);
      const zHeight = zBox.max.y - zBox.min.y;
      const zScale = RUNTIME_HEIGHT / zHeight;
      const zCenterX = (zBox.min.x + zBox.max.x) * 0.5;
      const zCenterZ = (zBox.min.z + zBox.max.z) * 0.5;

      const muscleMatShared = this.attachClip(new THREE.MeshPhysicalMaterial({
        color: 0x9e3434, emissive: 0x2b0a0a, emissiveIntensity: 0.12,
        roughness: 0.56, metalness: 0.02, clearcoat: 0.14,
        transparent: true, opacity: this.layerOpacity.muscles,
      }));
      const boneMatShared = this.attachClip(new THREE.MeshPhysicalMaterial({
        color: 0xe3dccb, emissive: 0x1a1710, emissiveIntensity: 0.08,
        roughness: 0.58, metalness: 0.02, clearcoat: 0.12,
        transparent: true, opacity: this.layerOpacity.skeleton,
      }));
      this.layerMaterials.muscles.push(muscleMatShared);
      this.layerMaterials.skeleton.push(boneMatShared);

      const muscleWrap = new THREE.Group();
      const boneWrap = new THREE.Group();
      const zMeshes = [];
      zRoot.traverse((n) => { if (n.isMesh) zMeshes.push(n); });

      zMeshes.forEach((mesh) => {
        mesh.updateWorldMatrix(true, false);
        const origMatName = mesh.material?.name || '';
        const isMuscle = /muscle/i.test(origMatName);
        const rawName = mesh.name || mesh.parent?.name || (isMuscle ? 'Muscle' : 'Bone');
        const clone = new THREE.Mesh(mesh.geometry, isMuscle ? muscleMatShared : boneMatShared);
        clone.matrix.copy(mesh.matrixWorld);
        clone.matrix.decompose(clone.position, clone.quaternion, clone.scale);
        clone.userData = {
          layer: isMuscle ? 'muscles' : 'skeleton',
          structureName: prettifyAnatomyName(rawName),
          organId: /sternum|rib|clavic|pector/i.test(rawName) ? 'heart' : /vertebr.*l[1-5]/i.test(rawName) ? 'kidneys' : null,
        };
        if (isMuscle) muscleWrap.add(clone);
        else boneWrap.add(clone);
        this.pickables.push(clone);
      });

      const applyZTransform = (grp) => {
        grp.scale.setScalar(zScale);
        grp.position.set(
          -zCenterX * zScale,
          RUNTIME_FLOOR_Y - zBox.min.y * zScale,
          DEPTH_REFERENCE - zCenterZ * zScale,
        );
      };
      applyZTransform(muscleWrap);
      applyZTransform(boneWrap);
      this.groups.muscles.add(muscleWrap);
      this.groups.skeleton.add(boneWrap);
      this.groups.muscles.visible = this.layerOpacity.muscles > 0.01;
      this.groups.skeleton.visible = this.layerOpacity.skeleton > 0.01;

      if (this.loadingBanner) this.loadingBanner.remove();
    } catch (err) {
      console.error('Failed to load 3D anatomy:', err);
      if (this.loadingBanner) this.loadingBanner.textContent = `3D Load Error: ${err.message}`;
    } finally {
      draco.dispose();
    }
  }

  buildThyroidMesh() {
    const pbr = ORGAN_PBR.thyroid;
    const g = new THREE.Group();
    const mat = this.attachClip(new THREE.MeshPhysicalMaterial({ color: pbr.color, emissive: pbr.color, emissiveIntensity: 0.16, roughness: pbr.roughness, clearcoat: pbr.clearcoat, transparent: true, opacity: pbr.opacity }));
    [-1, 1].forEach((s) => {
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.085, 22, 18), mat);
      lobe.scale.set(0.75, 1.35, 0.55);
      lobe.position.set(s * 0.09, 0, 0);
      g.add(lobe);
    });
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.05), mat));
    g.position.set(0, 2.28, 0.48);
    return { group: g, mat, pbr, name: 'Thyroid Gland' };
  }

  buildPancreasMesh() {
    const pbr = ORGAN_PBR.pancreas;
    const g = new THREE.Group();
    const mat = this.attachClip(new THREE.MeshPhysicalMaterial({ color: pbr.color, emissive: pbr.color, emissiveIntensity: 0.14, roughness: pbr.roughness, clearcoat: pbr.clearcoat, transparent: true, opacity: pbr.opacity }));
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.14, -0.06, 0.02), new THREE.Vector3(0.04, 0.02, 0.05), new THREE.Vector3(0.26, 0.08, -0.02)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.068, 12, false), mat));
    const stEntry = this.organGroups.stomach;
    if (stEntry) {
      const sb = new THREE.Box3();
      stEntry.nodes.forEach((n) => sb.expandByObject(n));
      const local = this.bodyRoot.worldToLocal(sb.getCenter(new THREE.Vector3()));
      g.position.set(local.x - 0.08, local.y - 0.16, local.z - 0.04);
    } else {
      g.position.set(0.08, 0.56, 0.42);
    }
    return { group: g, mat, pbr, name: 'Pancreas' };
  }

  addSupplementaryGland(id, { group, mat, pbr, name }) {
    const nodes = [];
    group.traverse((n) => {
      if (n.isMesh) {
        n.userData = { layer: 'organs', structureName: name, organId: id };
        nodes.push(n);
        this.pickables.push(n);
      }
    });
    this.groups.organs.add(group);
    this.layerMaterials.organs.push(mat);
    this.organGroups[id] = { nodes, materials: [mat], baseColor: pbr.color, baseOpacity: pbr.opacity };
  }

  buildPins() {
    this.labelsContainer.innerHTML = '';
    for (const [id, label] of Object.entries(PIN_LABELS)) {
      const btn = document.createElement('button');
      btn.className = 'organ-pin ok';
      btn.dataset.organ = id;
      btn.innerHTML = `<span class="sys-dot ok"></span><span>${label}</span>`;
      btn.addEventListener('click', () => this.onSelectOrgan(id));
      this.labelsContainer.appendChild(btn);
      this.pins[id] = btn;
    }
  }

  addAttributionBadge() {
    const badge = document.createElement('div');
    badge.className = 'attrib-badge';
    badge.textContent = 'Z-Anatomy (557 muscles, 269 bones · CC BY-SA 4.0) + BodyParts3D (DBCLS · CC BY-SA 2.1 JP) · Illustrative only';
    this.container.appendChild(badge);
  }

  /**
   * Raycast strictly against VISIBLE, UNCLIPPED geometry so slicing + peeling + pinpointing hit exact interior sites!
   */
  raycastVisible(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, this.camera);

    const activeTargets = this.pickables.filter((m) => {
      if (!m.visible) return false;
      const layer = m.userData?.layer;
      if (layer && !this.groups[layer]?.visible) return false;
      if (layer && this.layerOpacity[layer] < 0.08) return false;
      return true;
    });

    const hits = raycaster.intersectObjects(activeTargets, false);
    for (const hit of hits) {
      const clipped = this.clippingPlanes.some((p) => p.distanceToPoint(hit.point) < 0);
      if (!clipped) return hit;
    }
    return null;
  }

  bindInteractions() {
    let downX = 0;
    let downY = 0;

    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
    });

    this.renderer.domElement.addEventListener('pointermove', (e) => {
      if (!this.modelReady) return;
      const hit = this.raycastVisible(e.clientX, e.clientY);
      if (hit) {
        this.onHoverStructure({
          name: hit.object.userData.structureName || 'Anatomy',
          layer: hit.object.userData.layer || 'organs',
        });
      } else {
        this.onHoverStructure(null);
      }
    });

    this.renderer.domElement.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6 || !this.modelReady) return;
      const hit = this.raycastVisible(e.clientX, e.clientY);
      if (!hit) return;

      if (this.toolMode === 'peel') {
        hit.object.visible = false;
        this.peeledStack.push(hit.object);
        this.onPeelChange({ count: this.peeledStack.length, lastName: hit.object.userData.structureName });
        return;
      }

      if (this.toolMode === 'pinpoint') {
        this.onPinpointRequest({
          structureName: hit.object.userData.structureName || 'Body Region',
          organId: hit.object.userData.organId || null,
          layer: hit.object.userData.layer || 'surface',
          position: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
        });
        return;
      }

      // Default explore mode
      const oid = hit.object.userData.organId;
      if (oid && ['heart', 'liver', 'lungs', 'kidneys', 'thyroid', 'pancreas', 'stomach', 'intestines', 'brain'].includes(oid)) {
        const mapped = oid === 'stomach' || oid === 'intestines' ? 'gi' : oid === 'brain' ? 'neuro' : oid;
        this.onSelectOrgan(mapped);
      }
    });
  }

  setToolMode(mode) {
    this.toolMode = mode;
    if (this.renderer?.domElement) {
      this.renderer.domElement.style.cursor = mode === 'pinpoint' ? 'crosshair' : mode === 'peel' ? 'cell' : 'grab';
    }
  }

  undoPeel() {
    const obj = this.peeledStack.pop();
    if (obj) obj.visible = true;
    this.onPeelChange({ count: this.peeledStack.length });
  }

  restoreAllPeeled() {
    while (this.peeledStack.length) {
      const obj = this.peeledStack.pop();
      obj.visible = true;
    }
    this.onPeelChange({ count: 0 });
  }

  setLayerOpacity(layer, value01) {
    const v = Math.max(0, Math.min(1, Number(value01)));
    this.layerOpacity[layer] = v;
    const grp = this.groups[layer];
    if (grp) grp.visible = v > 0.01;
    (this.layerMaterials[layer] || []).forEach((m) => {
      m.opacity = v;
      m.depthWrite = v > 0.85 && layer !== 'skin';
    });
  }

  applyPreset(preset) {
    const table = {
      surface: { skin: 0.92, muscles: 0.0, skeleton: 0.0, organs: 0.0, vessels: 0.0 },
      muscular: { skin: 0.08, muscles: 0.94, skeleton: 0.55, organs: 0.35, vessels: 0.3 },
      deep: { skin: 0.14, muscles: 0.0, skeleton: 0.52, organs: 0.96, vessels: 0.48 },
      skeleton: { skin: 0.05, muscles: 0.0, skeleton: 0.98, organs: 0.18, vessels: 0.18 },
      xray: { skin: 0.12, muscles: 0.18, skeleton: 0.72, organs: 0.82, vessels: 0.7 },
    };
    const cfg = table[preset] || table.deep;
    Object.entries(cfg).forEach(([layer, op]) => this.setLayerOpacity(layer, op));
    return cfg;
  }

  setSlice(axis, pct01) {
    const t = Math.max(0.02, Math.min(1, Number(pct01)));
    this.sliceValues[axis] = t;
    const b = SLICE_BOUNDS[axis];
    if (!b) return;
    const coord = b.min + t * (b.max - b.min);
    const active = t < 0.995;

    if (axis === 'axial') {
      this.planeAxial.constant = active ? coord : 10;
      this.guideAxial.visible = active;
      this.guideAxial.position.set(0, coord, 0.22);
    } else if (axis === 'coronal') {
      this.planeCoronal.constant = active ? coord : 10;
      this.guideCoronal.visible = active;
      this.guideCoronal.position.set(0, 0.1, coord);
    } else if (axis === 'sagittal') {
      this.planeSagittal.constant = active ? coord : 10;
      this.guideSagittal.visible = active;
      this.guideSagittal.position.set(coord, 0.1, 0.22);
    }
  }

  resetSlices() {
    this.setSlice('axial', 1);
    this.setSlice('coronal', 1);
    this.setSlice('sagittal', 1);
  }

  updateOrganStatuses(statusMap = {}, bpm = 72) {
    this.organStatus = { ...this.organStatus, ...statusMap };
    if (Number.isFinite(bpm) && bpm > 35 && bpm < 160) this.bpm = bpm;
    if (this.useFallback) return;

    const pinStatusKey = {
      brain: 'neuro',
      thyroid: 'thyroid',
      lungs: 'lungs',
      heart: 'heart',
      liver: 'liver',
      stomach: 'gi',
      pancreas: 'pancreas',
      kidneys: 'kidneys',
    };
    const rankP = { ok: 4, P3: 3, P2: 2, P1: 1, P0: 0 };

    for (const [id, entry] of Object.entries(this.organGroups)) {
      if (!PIN_LABELS[id]) continue;
      let st = this.organStatus[pinStatusKey[id] || id] || 'ok';
      // Combine ENT into the neck thyroid/ENT pin and blood into heart pin if worse
      if (id === 'thyroid' && (rankP[this.organStatus.ent] ?? 4) < (rankP[st] ?? 4)) st = this.organStatus.ent;
      if (id === 'heart' && (rankP[this.organStatus.blood] ?? 4) < (rankP[st] ?? 4)) st = this.organStatus.blood;
      // Keep natural tissue PBR colors! Highlight alerts gently via faint emissive + pins/dots
      entry.materials.forEach((m) => {
        m.emissive.setHex(st === 'ok' || st === 'P3' ? entry.baseColor : STATUS_COLORS[st]);
        m.emissiveIntensity = st === 'P0' ? 0.42 : st === 'P1' ? 0.3 : st === 'P2' ? 0.2 : 0.12;
      });
      if (this.pins[id]) {
        this.pins[id].className = `organ-pin ${st}`;
        const dot = this.pins[id].querySelector('.sys-dot');
        if (dot) dot.className = `sys-dot ${st}`;
      }
    }
    this.applyIsolation();
  }

  syncPainPins(pins = []) {
    this.painPinData = Array.isArray(pins) ? pins : [];
    if (!this.painPinGroup) return;

    // Clear old markers
    while (this.painPinGroup.children.length) {
      const c = this.painPinGroup.children.pop();
      c.geometry?.dispose();
    }
    this.painPinMeshes.clear();
    this.painPinElements.forEach((el) => el.remove());
    this.painPinElements.clear();

    for (const pin of this.painPinData) {
      if (!pin.position) continue;
      const color = pin.severity >= 7 ? 0xef4444 : pin.severity >= 4 ? 0xf97316 : 0xf59e0b;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 18, 16),
        new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.92 }),
      );
      mesh.position.set(pin.position.x, pin.position.y, pin.position.z);
      mesh.renderOrder = 20;
      this.painPinGroup.add(mesh);
      this.painPinMeshes.set(pin.id, mesh);

      const tag = document.createElement('button');
      tag.className = 'pain-3d-tag';
      tag.innerHTML = `<b>!</b> ${pin.severity}/10`;
      tag.title = `${pin.structureName} — ${pin.painType}`;
      tag.addEventListener('click', () => {
        this.focusPoint(pin.position);
        this.onSelectPainPin(pin);
      });
      this.labelsContainer.appendChild(tag);
      this.painPinElements.set(pin.id, tag);
    }
  }

  focusPoint(pos) {
    if (!pos) return;
    gsap.to(this.camera.position, { x: pos.x + 0.35, y: pos.y + 0.2, z: pos.z + 1.45, duration: 0.7, ease: 'power2.inOut' });
    gsap.to(this.controls.target, { x: pos.x, y: pos.y, z: pos.z, duration: 0.7, ease: 'power2.inOut', onUpdate: () => this.controls.update() });
  }

  focusSystem(systemId) {
    const mapKey = systemId === 'metabolic'
      ? 'pancreas'
      : systemId === 'blood'
        ? 'heart'
        : systemId === 'gi'
          ? 'stomach'
          : systemId === 'neuro'
            ? 'brain'
            : systemId;
    this.selected = mapKey || 'overview';
    if (this.useFallback) return;

    // Gentle anatomical layer cue for non-organ specialty views
    if (systemId === 'msk' && this.modelReady) {
      this.setLayerOpacity('muscles', Math.max(this.layerOpacity.muscles, 0.48));
      this.setLayerOpacity('skeleton', Math.max(this.layerOpacity.skeleton, 0.85));
      this.setLayerOpacity('skin', Math.min(this.layerOpacity.skin, 0.08));
    } else if (systemId === 'skin' && this.modelReady) {
      this.setLayerOpacity('skin', Math.max(this.layerOpacity.skin, 0.65));
    }

    if (this.selected === 'overview' || systemId === 'senior') {
      gsap.to(this.camera.position, { x: 0.45, y: 0.62, z: 5.35, duration: 0.85, ease: 'power2.inOut' });
      gsap.to(this.controls.target, { x: 0, y: 0.44, z: 0.14, duration: 0.85, ease: 'power2.inOut', onUpdate: () => this.controls.update() });
    } else if (systemId === 'skin') {
      gsap.to(this.camera.position, { x: 0.35, y: 0.5, z: 4.65, duration: 0.85, ease: 'power2.inOut' });
      gsap.to(this.controls.target, { x: 0, y: 0.32, z: 0.14, duration: 0.85, ease: 'power2.inOut', onUpdate: () => this.controls.update() });
    } else if (systemId === 'msk') {
      gsap.to(this.camera.position, { x: 0.85, y: 0.35, z: 3.65, duration: 0.85, ease: 'power2.inOut' });
      gsap.to(this.controls.target, { x: 0, y: 0.15, z: 0.18, duration: 0.85, ease: 'power2.inOut', onUpdate: () => this.controls.update() });
    } else if (systemId === 'ent') {
      const ty = this.organGroups.thyroid?.center;
      const target = ty ? new THREE.Vector3(ty.x, ty.y + 0.18, ty.z) : new THREE.Vector3(0, 1.56, 0.25);
      gsap.to(this.camera.position, { x: target.x + 0.22, y: target.y + 0.08, z: target.z + 1.15, duration: 0.85, ease: 'power2.inOut' });
      gsap.to(this.controls.target, { x: target.x, y: target.y, z: target.z, duration: 0.85, ease: 'power2.inOut', onUpdate: () => this.controls.update() });
    } else if (systemId === 'gi' && this.organGroups.stomach?.center) {
      const box = new THREE.Box3();
      this.organGroups.stomach.nodes.forEach((n) => box.expandByObject(n));
      if (this.organGroups.intestines) this.organGroups.intestines.nodes.forEach((n) => box.expandByObject(n));
      const c = box.getCenter(new THREE.Vector3());
      gsap.to(this.camera.position, { x: c.x + 0.26, y: c.y + 0.12, z: c.z + 1.65, duration: 0.85, ease: 'power2.inOut' });
      gsap.to(this.controls.target, { x: c.x, y: c.y, z: c.z, duration: 0.85, ease: 'power2.inOut', onUpdate: () => this.controls.update() });
    } else if (this.organGroups[this.selected]?.center) {
      const entry = this.organGroups[this.selected];
      const c = entry.center;
      const dist = Math.max(1.0, Math.min(2.45, Math.max(entry.size.x, entry.size.y) * 2.9));
      const xOff = this.selected === 'liver' ? -0.4 : this.selected === 'heart' ? 0.34 : 0.18;
      gsap.to(this.camera.position, { x: c.x + xOff, y: c.y + 0.16, z: c.z + dist, duration: 0.85, ease: 'power2.inOut' });
      gsap.to(this.controls.target, { x: c.x, y: c.y, z: c.z, duration: 0.85, ease: 'power2.inOut', onUpdate: () => this.controls.update() });
    } else {
      gsap.to(this.camera.position, { x: 0.45, y: 0.56, z: 4.9, duration: 0.85, ease: 'power2.inOut' });
      gsap.to(this.controls.target, { x: 0, y: 0.35, z: 0.14, duration: 0.85, ease: 'power2.inOut', onUpdate: () => this.controls.update() });
    }
    this.applyIsolation();
  }

  setIsolated(flag) {
    this.isolated = Boolean(flag);
    this.applyIsolation();
  }

  applyIsolation() {
    if (this.useFallback || !this.modelReady) return;
    const isSpecific = this.isolated && this.selected !== 'overview' && Boolean(this.organGroups[this.selected]);
    for (const [id, entry] of Object.entries(this.organGroups)) {
      const targetOp = !isSpecific || id === this.selected ? (entry.baseOpacity * (this.layerOpacity.organs / 0.96)) : 0.05;
      entry.materials.forEach((m) => gsap.to(m, { opacity: Math.min(1, targetOp), duration: 0.3 }));
    }
    this.groups.skin.visible = this.layerOpacity.skin > 0.01 && !isSpecific;
    this.groups.muscles.visible = this.layerOpacity.muscles > 0.01 && !isSpecific;
    this.groups.skeleton.visible = this.layerOpacity.skeleton > 0.01 && !isSpecific;
  }

  setShowLabels(visible) {
    this.showLabels = Boolean(visible);
    this.labelsContainer.style.display = this.showLabels ? 'block' : 'none';
  }

  zoom(factor) {
    if (this.useFallback) return;
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).multiplyScalar(factor);
    const len = Math.max(0.65, Math.min(9.5, dir.length()));
    dir.setLength(len);
    gsap.to(this.camera.position, {
      x: this.controls.target.x + dir.x, y: this.controls.target.y + dir.y, z: this.controls.target.z + dir.z,
      duration: 0.3,
    });
  }

  togglePause() {
    this.paused = !this.paused;
    return this.paused;
  }

  handleResize() {
    if (this.useFallback || !this.renderer) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  updatePinPositions() {
    if (!this.showLabels || !this.modelReady) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    for (const [id, vec] of Object.entries(this.pinAnchors)) {
      const btn = this.pins[id];
      if (!btn) continue;
      const proj = vec.clone().project(this.camera);
      const visible = proj.z < 1 && Math.abs(proj.x) <= 1.02 && Math.abs(proj.y) <= 1.02;
      btn.style.display = visible ? 'inline-flex' : 'none';
      if (visible) {
        btn.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
        btn.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
      }
    }
    for (const pin of this.painPinData) {
      const el = this.painPinElements.get(pin.id);
      if (!el || !pin.position) continue;
      const proj = new THREE.Vector3(pin.position.x, pin.position.y, pin.position.z).project(this.camera);
      const visible = proj.z < 1 && Math.abs(proj.x) <= 1.02 && Math.abs(proj.y) <= 1.02;
      el.style.display = visible ? 'inline-flex' : 'none';
      if (visible) {
        el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
        el.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
      }
    }
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    if (!this.renderer) return;

    const t = this.clock.getElapsedTime();
    if (!this.paused) {
      // Heartbeat pulse synced to Watch RHR BPM
      if (this.organGroups.heart) {
        const phase = (t * (this.bpm / 60)) % 1;
        const beat = Math.exp(-Math.pow((phase - 0.14) / 0.055, 2)) * 0.42 + Math.exp(-Math.pow((phase - 0.3) / 0.07, 2)) * 0.18;
        const baseE = this.organStatus.heart === 'P0' ? 0.38 : this.organStatus.heart === 'P1' ? 0.25 : 0.14;
        this.organGroups.heart.materials.forEach((m) => { m.emissiveIntensity = baseE + beat; });
      }
      // Pulsing pain pin beacons
      this.painPinMeshes.forEach((mesh) => {
        mesh.scale.setScalar(1 + Math.sin(t * 4.5) * 0.22);
      });
      if (this.scanRing) {
        this.scanRing.position.y = Math.sin(t * 0.42) * 1.4 + 0.25;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.updatePinPositions();
  }

  activate2DFallback() {
    this.useFallback = true;
    this.container.classList.add('hidden');
    this.labelsContainer.classList.add('hidden');
    this.fallbackContainer.classList.remove('hidden');
    this.fallbackContainer.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#94A3B8;font-size:12px;">2D Fallback (WebGL disabled)</div>`;
  }
}
