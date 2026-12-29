import { readFileSync } from 'node:fs';
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  FrontSide,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Ray,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { parts } from '../src/data/phones/iphone-18-pro/parts';
import { getGeometryBVH, MeshBVH } from '../src/engine/bvh';
import type { Stage } from '../src/engine/stage';
import { PhoneViewer } from '../src/engine/viewer';
import type { PhoneModel } from '../src/core/types';

const GLB_PATH = 'public/models/iphone-18-pro.glb';

async function loadRealGlbParts(): Promise<Map<string, Object3D>> {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const raw = readFileSync(GLB_PATH);
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const gltf = await new Promise<{ scene: Object3D }>((resolve, reject) => {
    loader.parse(ab, '', resolve, reject);
  });
  const map = new Map<string, Object3D>();
  for (const node of [...gltf.scene.children]) {
    const id = node.userData.partId as string | undefined;
    if (!id) continue;
    node.removeFromParent();
    map.set(id, node);
  }
  return map;
}

/** Reference brute-force pick matching the original PhoneViewer.pick() semantics. */
function referencePick(
  root: Object3D,
  camera: PerspectiveCamera,
  ndc: Vector2,
  opacityOf: (id: string) => number,
): string | null {
  const rc = new Raycaster();
  rc.setFromCamera(ndc, camera);
  const hits = rc.intersectObject(root, true);
  for (const h of hits) {
    let o: Object3D | null = h.object;
    let visible = true;
    let id: string | null = null;
    while (o) {
      if (!o.visible) visible = false;
      if (!id && o.userData.partId) id = o.userData.partId;
      o = o.parent;
    }
    if (!visible || !id) continue;
    if (opacityOf(id) < 0.3) continue;
    return id;
  }
  return null;
}

function makeMockStage(): Stage {
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 16 / 9, 5, 5000);
  camera.position.set(230, 110, 330);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return {
    scene,
    camera,
    invalidate() {},
    onFrame() {},
  } as unknown as Stage;
}

function makeMinimalModel(): PhoneModel {
  return {
    id: 'iphone-18-pro',
    name: 'iPhone 18 Pro',
    size: [71.9, 150, 8.75],
    sizeNote: '',
    source: { title: '', url: '', date: '' },
    parts,
    guideOrder: parts.filter((p) => p.removable).map((p) => p.id),
    load: async () => new Map(),
  };
}

describe('MeshBVH and PhoneViewer.pick exact parity', () => {
  it('matches THREE.Raycaster on real iphone-18-pro.glb across 300+ rays, multiple angles, and teardown states', async () => {
    const objs = await loadRealGlbParts();
    const stage = makeMockStage();
    const viewer = new PhoneViewer(makeMinimalModel(), stage, objs);

    // Access private views map only to read exact part opacity for the reference checker.
    const views = (viewer as unknown as { views: Map<string, { opacity: number }> }).views;
    const opacityOf = (id: string) => views.get(id)?.opacity ?? 0;

    const angles: [number, number, number][] = [
      [0, 0, 420], // front
      [0, 0, -420], // back
      [230, 110, 330], // 45 deg
      [-420, 20, 40], // side
      [-180, -140, -310], // oblique bottom-back
    ];

    // Dense grid covering both phone hits across all parts and outer misses (63 rays per angle)
    const xCoords = [-0.6, -0.2, -0.1, -0.04, 0, 0.04, 0.1, 0.2, 0.6];
    const yCoords = [-0.8, -0.45, -0.22, 0, 0.22, 0.45, 0.8];
    const ndc = new Vector2();

    let totalRays = 0;
    let totalHits = 0;
    let totalMisses = 0;

    const checkAllAngles = () => {
      viewer.root.updateMatrixWorld(true);
      for (const [x, y, z] of angles) {
        stage.camera.position.set(x, y, z);
        stage.camera.lookAt(0, 0, 0);
        stage.camera.updateMatrixWorld(true);

        for (const nx of xCoords) {
          for (const ny of yCoords) {
            ndc.set(nx, ny);
            const got = viewer.pick(ndc);
            const want = referencePick(viewer.root, stage.camera, ndc, opacityOf);
            expect(got, `ray (${nx},${ny}) from [${x},${y},${z}]`).toBe(want);
            totalRays++;
            if (got) totalHits++;
            else totalMisses++;
          }
        }
      }
    };

    // 1. Fully assembled
    checkAllAngles();

    // 2. Half-teardown + exploded + xray + extras toggled
    const removeIds = ['backGlass', 'display', 'battery', 'vc', 'cameraRear'];
    for (const id of removeIds) viewer.setOut(id, 1);
    viewer.explode = 0.5;
    viewer.xray = true;
    viewer.extrasOn.add('apBoard');
    viewer.extrasOn.add('soc');
    viewer.refresh();
    checkAllAngles();

    // 3. Focus mode on a nested child part (soc)
    viewer.xray = false;
    viewer.explode = 0;
    viewer.focus = 'soc';
    viewer.refresh();
    checkAllAngles();

    expect(totalRays).toBeGreaterThanOrEqual(700);
    expect(totalHits).toBeGreaterThan(100);
    expect(totalMisses).toBeGreaterThan(100);
  });

  it('matches exact hit distances on the quantized high-poly frame mesh in iphone-18-pro.glb', async () => {
    const objs = await loadRealGlbParts();
    const frameObj = objs.get('frame')!;
    let biggestMesh: Mesh | null = null;
    let biggestTris = 0;
    frameObj.traverse((o) => {
      if ((o as Mesh).isMesh) {
        const m = o as Mesh;
        const count = m.geometry.index ? m.geometry.index.count / 3 : m.geometry.getAttribute('position').count / 3;
        if (count > biggestTris) {
          biggestTris = count;
          biggestMesh = m;
        }
      }
    });
    expect(biggestMesh).not.toBeNull();
    expect(biggestTris).toBeGreaterThan(10_000);

    const mesh = biggestMesh!;
    mesh.updateMatrixWorld(true);
    const bvh = getGeometryBVH(mesh.geometry);
    const rc = new Raycaster();
    const localRay = new Ray();
    const inv = mesh.matrixWorld.clone().invert();

    let hits = 0;
    for (let i = 0; i < 60; i++) {
      const theta = (i / 60) * Math.PI * 2;
      const y = ((i % 10) - 4.5) * 14;
      const origin = new Vector3(Math.cos(theta) * 200, y, Math.sin(theta) * 200);
      const dir = new Vector3(0, y * 0.5, 0).sub(origin).normalize();
      rc.set(origin, dir);
      const refHits = rc.intersectObject(mesh, false);

      localRay.copy(rc.ray).applyMatrix4(inv);
      const e = mesh.matrixWorld.elements;
      const ld = localRay.direction;
      const scale = Math.hypot(
        e[0] * ld.x + e[4] * ld.y + e[8] * ld.z,
        e[1] * ld.x + e[5] * ld.y + e[9] * ld.z,
        e[2] * ld.x + e[6] * ld.y + e[10] * ld.z,
      );
      const side = Array.isArray(mesh.material) ? mesh.material[0].side : mesh.material.side;
      const t = bvh.raycast(localRay, side);

      if (refHits.length === 0) {
        expect(t).toBe(Infinity);
      } else {
        hits++;
        expect(t * scale).toBeCloseTo(refHits[0].distance, 4);
      }
    }
    expect(hits).toBeGreaterThan(20);
  });

  it('handles quantized Int16 attributes, FrontSide/BackSide/DoubleSide, non-indexed, transforms, and axis-aligned rays', () => {
    // Build a quantized Int16 normalized BufferGeometry (> 64 tris)
    const srcGeo = new SphereGeometry(1, 16, 12);
    const pos = srcGeo.getAttribute('position');
    const qArr = new Int16Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      qArr[i * 3] = Math.round(pos.getX(i) * 32767);
      qArr[i * 3 + 1] = Math.round(pos.getY(i) * 32767);
      qArr[i * 3 + 2] = Math.round(pos.getZ(i) * 32767);
    }
    const qGeo = new BufferGeometry();
    qGeo.setAttribute('position', new BufferAttribute(qArr, 3, true));
    qGeo.setIndex(srcGeo.getIndex()!.clone());

    // Also test a small non-indexed box (<= 64 tris)
    const smallGeo = new BoxGeometry(2, 2, 2).toNonIndexed();

    const sides = [FrontSide, BackSide, DoubleSide] as const;
    const rc = new Raycaster();

    for (const geo of [qGeo, smallGeo]) {
      const bvh = new MeshBVH(geo);
      for (const side of sides) {
        const mesh = new Mesh(geo, new MeshBasicMaterial({ side }));
        mesh.position.set(5, -3, 2);
        mesh.rotation.set(0.4, -0.7, 0.2);
        mesh.scale.set(2, 0.5, 3);
        mesh.updateMatrixWorld(true);
        const inv = mesh.matrixWorld.clone().invert();
        const localRay = new Ray();

        // Include axis-aligned rays and oblique rays
        const rays: [Vector3, Vector3][] = [
          [new Vector3(5, -3, 20), new Vector3(0, 0, -1)],
          [new Vector3(5, -3, -20), new Vector3(0, 0, 1)],
          [new Vector3(20, -3, 2), new Vector3(-1, 0, 0)],
          [new Vector3(5, 20, 2), new Vector3(0, -1, 0)],
          [new Vector3(5, -3, 2), new Vector3(1, 0, 0)], // ray starting inside!
          [new Vector3(15, 10, 15), new Vector3(-10, -13, -13).normalize()],
          [new Vector3(50, 50, 50), new Vector3(0, 1, 0)], // miss
        ];

        for (const [o, d] of rays) {
          rc.set(o, d);
          const ref = rc.intersectObject(mesh, false);
          localRay.copy(rc.ray).applyMatrix4(inv);
          const e = mesh.matrixWorld.elements;
          const ld = localRay.direction;
          const scale = Math.hypot(
            e[0] * ld.x + e[4] * ld.y + e[8] * ld.z,
            e[1] * ld.x + e[5] * ld.y + e[9] * ld.z,
            e[2] * ld.x + e[6] * ld.y + e[10] * ld.z,
          );
          const t = bvh.raycast(localRay, side);
          if (ref.length === 0) {
            expect(t).toBe(Infinity);
          } else {
            expect(t * scale).toBeCloseTo(ref[0].distance, 4);
          }
        }
      }
    }
  });
});
