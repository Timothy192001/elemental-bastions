import {
  DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, PerspectiveCamera, Quaternion, Sphere, Vector3,
} from 'three';
import type { Camera } from 'three';
import { ASSET_CATALOG } from '../catalog.ts';
import type { AssetId } from '../catalog.ts';
import type { AssetLibrary } from '../generators/library.ts';
import { LODS } from '../generators/types.ts';
import type { Lod } from '../generators/types.ts';
import type { ScatterInstance } from '../scatter/types.ts';
import { pickLod, planBatches, QUALITY } from './budget.ts';
import type { AssetPlan, BatchPlan, LodDistances, QualitySettings, QualityTier } from './budget.ts';

export interface ScatterFieldOptions {
  quality?: QualityTier;
  /** Override single settings of the tier. */
  settings?: Partial<QualitySettings>;
  /** Side of a culling cell in metres. */
  cellSize?: number;
}

export interface ScatterFieldStats {
  instances: number;
  visible: number;
  /** Main pass plus shadow pass. Never above `budget.maxDrawCalls`. */
  drawCalls: number;
  /** Main pass only. */
  triangles: number;
  /** Current automatic LOD distance factor; below 1 when over budget. */
  adaptiveScale: number;
  /** True if even the shortest LOD distances exceed the triangle budget. */
  overBudget: boolean;
  /** Times the instance buffers were rebuilt; idle frames do not add to it. */
  rebuilds: number;
}

/** Instances of one asset inside one grid cell. */
interface Cell {
  asset: number;
  sphere: Sphere;
  members: Uint32Array;
}

interface Batch {
  meshes: InstancedMesh[];
  triangles: number;
  capacity: number;
  count: number;
  matrices: Float32Array;
  colors: Float32Array;
}

const MOVE_LIMIT = 1.5;
const TURN_LIMIT = (4 * Math.PI) / 180;
const MIN_SCALE = 0.25;

/**
 * Draws scattered instances with one InstancedMesh per mesh and material.
 *
 * Call `update(camera)` every frame. It culls whole cells against the view,
 * picks an LOD per instance and refills the instance buffers, but only once
 * the camera has moved or turned enough to matter; still frames cost nothing.
 * The buffers are view-dependent, so use one field per simultaneous camera.
 */
export class ScatterField {
  readonly group = new Group();
  readonly plan: BatchPlan;
  readonly budget: QualitySettings;
  readonly stats: ScatterFieldStats;

  private readonly library: AssetLibrary;
  private readonly cells: Cell[] = [];
  private readonly distances: LodDistances[];
  private readonly batches = new Map<number, Batch>();
  private readonly instanceVariant: Uint8Array;
  private readonly lods: Int8Array;
  private readonly matrices: Float32Array;
  private readonly colors: Float32Array;
  private readonly positions: Float32Array;

  private readonly frustum = new Frustum();
  private readonly lastPosition = new Vector3(Infinity, Infinity, Infinity);
  private readonly lastRotation = new Quaternion();
  private readonly lastProjection = new Matrix4();
  private settled = false;
  private allRound = false;

  constructor(instances: readonly ScatterInstance[], library: AssetLibrary, options: ScatterFieldOptions = {}) {
    this.group.name = 'ScatterField';
    this.library = library;
    this.budget = { ...QUALITY[options.quality ?? 'balanced'], ...options.settings };
    const used = [...new Set(instances.map((i) => i.asset))];
    this.plan = planBatches(used, this.budget, (asset, lod) => library.get(asset, 0, lod).parts.length);
    this.distances = this.plan.assets.map((p) => ASSET_CATALOG[p.asset].lodDistances);
    this.stats = { instances: instances.length, visible: 0, drawCalls: 0, triangles: 0, adaptiveScale: 1, overBudget: false, rebuilds: 0 };

    const n = instances.length;
    this.matrices = new Float32Array(n * 16);
    this.colors = new Float32Array(n * 3);
    this.positions = new Float32Array(n * 3);
    this.instanceVariant = new Uint8Array(n);
    this.lods = new Int8Array(n).fill(-1);
    this.index(instances, options.cellSize ?? 32);
  }

  /** Call once per frame. Returns true when buffers were rebuilt. */
  update(camera: Camera, timeSeconds?: number): boolean {
    if (timeSeconds !== undefined) this.library.materials.wind.time.value = timeSeconds;
    camera.updateMatrixWorld();
    const position = new Vector3().setFromMatrixPosition(camera.matrixWorld);
    const rotation = new Quaternion().setFromRotationMatrix(camera.matrixWorld);
    if (
      this.settled &&
      position.distanceTo(this.lastPosition) < MOVE_LIMIT &&
      rotation.angleTo(this.lastRotation) < TURN_LIMIT &&
      camera.projectionMatrix.equals(this.lastProjection)
    ) return false;
    this.lastPosition.copy(position);
    this.lastRotation.copy(rotation);
    this.lastProjection.copy(camera.projectionMatrix);
    this.frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);

    // Zooming in magnifies distant things, so judge LOD by apparent size.
    const zoom = camera instanceof PerspectiveCamera ? Math.tan((camera.getEffectiveFOV() * Math.PI) / 360) / Math.tan((50 * Math.PI) / 360) : 1;
    const stats = this.stats;
    // Creep back toward full detail; a rebuild that overshoots pulls it in.
    stats.adaptiveScale = Math.min(1, stats.adaptiveScale * 1.03);
    for (let pass = 0; ; pass++) {
      this.select(position, (this.budget.distanceScale * stats.adaptiveScale) / zoom);
      stats.overBudget = stats.triangles > this.budget.maxTriangles;
      if (!stats.overBudget || stats.adaptiveScale <= MIN_SCALE || pass === 7) break;
      stats.adaptiveScale = Math.max(MIN_SCALE, stats.adaptiveScale * Math.min(0.9, Math.sqrt(this.budget.maxTriangles / stats.triangles)));
    }
    this.upload();
    stats.rebuilds++;
    this.settled = true;
    return true;
  }

  /** Fill the buffers for a picture taken all round `eye` (nothing is culled by a view). The next `update` starts afresh. */
  fillAround(eye: Vector3): void {
    this.allRound = true;
    this.select(eye, this.budget.distanceScale);
    this.allRound = false;
    this.upload();
    this.settled = false;
  }

  /** Follow a new quality tier: distances and budgets only, so nothing is rebuilt or compiled. */
  retune(settings: Pick<QualitySettings, 'distanceScale' | 'maxTriangles' | 'shadowRadius'>): void {
    Object.assign(this.budget, settings);
    this.settled = false;
  }

  /** Release GPU buffers. The library is shared, so dispose it separately. */
  dispose(): void {
    for (const batch of this.batches.values()) for (const mesh of batch.meshes) mesh.dispose();
    this.batches.clear();
    this.group.clear();
    this.group.removeFromParent();
  }

  private index(instances: readonly ScatterInstance[], cellSize: number): void {
    const planIndex = new Map<AssetId, number>(this.plan.assets.map((p, i) => [p.asset, i]));
    const bounds = this.plan.assets.map((p) => this.boundsOf(p));
    const buckets = new Map<string, number[]>();
    const matrix = new Matrix4();
    const q = new Quaternion();
    instances.forEach((it, i) => {
      const asset = planIndex.get(it.asset);
      if (asset === undefined) return; // dropped by the draw-call budget
      matrix.compose(new Vector3(it.x, it.y, it.z), q.set(it.qx, it.qy, it.qz, it.qw), new Vector3(it.sx, it.sy, it.sz));
      matrix.toArray(this.matrices, i * 16);
      this.colors.set([it.r, it.g, it.b], i * 3);
      this.positions.set([it.x, it.y, it.z], i * 3);
      this.instanceVariant[i] = it.variant;
      const key = `${asset}/${Math.floor(it.x / cellSize)}/${Math.floor(it.z / cellSize)}`;
      const bucket = buckets.get(key);
      if (bucket) bucket.push(i);
      else buckets.set(key, [i]);
    });
    const p = new Vector3();
    for (const [key, members] of buckets) {
      const asset = Number(key.slice(0, key.indexOf('/')));
      const center = new Vector3();
      for (const i of members) center.add(p.fromArray(this.positions, i * 3));
      center.divideScalar(members.length);
      let radius = 0;
      for (const i of members) {
        const it = instances[i];
        radius = Math.max(radius, p.fromArray(this.positions, i * 3).distanceTo(center) + bounds[asset] * Math.max(it.sx, it.sy, it.sz));
      }
      this.cells.push({ asset, sphere: new Sphere(center, radius), members: Uint32Array.from(members) });
    }
  }

  /** Farthest any vertex lies from the asset's origin, at scale 1. */
  private boundsOf(plan: AssetPlan): number {
    let reach = 0;
    for (const lod of LODS) {
      for (let v = 0; v < plan.variants[lod]; v++) {
        for (const part of this.library.get(plan.asset, v, lod).parts) {
          const s = part.geometry.boundingSphere!;
          reach = Math.max(reach, s.center.length() + s.radius);
        }
      }
    }
    return reach;
  }

  private select(eye: Vector3, scale: number): void {
    for (const batch of this.batches.values()) batch.count = 0;
    let visible = 0;
    let triangles = 0;
    const padded = new Sphere();
    for (const cell of this.cells) {
      const plan = this.plan.assets[cell.asset];
      const base = this.distances[cell.asset];
      const limits: LodDistances = [base[0] * scale, base[1] * scale, base[2] * scale];
      const away = cell.sphere.center.distanceTo(eye);
      const cull = limits[2] * 1.08;
      if (away - cell.sphere.radius > cull) continue;
      // Pad by how far the view can drift before the next rebuild.
      padded.center.copy(cell.sphere.center);
      padded.radius = cell.sphere.radius + MOVE_LIMIT + away * Math.tan(TURN_LIMIT);
      const castsNearby = plan.shadowLod >= 0 && away - cell.sphere.radius < this.budget.shadowRadius;
      if (!castsNearby && !this.allRound && !this.frustum.intersectsSphere(padded)) continue;
      const detail = ASSET_CATALOG[plan.asset].role === 'detail';
      for (const i of cell.members) {
        const dx = this.positions[i * 3] - eye.x;
        const dy = this.positions[i * 3 + 1] - eye.y;
        const dz = this.positions[i * 3 + 2] - eye.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const picked = pickLod(distance, limits, this.lods[i]);
        this.lods[i] = picked;
        if (picked === -1) continue;
        const lod: Lod = plan.variants[picked] === 0 ? 2 : picked;
        // Grass and rubble shrink away over the last quarter, not all at once.
        const fade = detail ? Math.min(1, Math.max(0.02, (limits[2] - distance) / (limits[2] * 0.25))) : 1;
        const batch = this.batch(cell.asset, this.instanceVariant[i] % plan.variants[lod], lod);
        this.write(batch, i, fade);
        triangles += batch.triangles;
        visible++;
      }
    }
    this.stats.visible = visible;
    this.stats.triangles = triangles;
  }

  private write(batch: Batch, i: number, fade: number): void {
    if (batch.count === batch.capacity) {
      batch.capacity *= 2;
      const matrices = new Float32Array(batch.capacity * 16);
      const colors = new Float32Array(batch.capacity * 3);
      matrices.set(batch.matrices);
      colors.set(batch.colors);
      batch.matrices = matrices;
      batch.colors = colors;
    }
    const o = batch.count * 16;
    const s = i * 16;
    for (let k = 0; k < 16; k++) batch.matrices[o + k] = this.matrices[s + k];
    if (fade < 1) for (let k = 0; k < 12; k++) batch.matrices[o + k] *= fade;
    const c = batch.count * 3;
    batch.colors[c] = this.colors[i * 3];
    batch.colors[c + 1] = this.colors[i * 3 + 1];
    batch.colors[c + 2] = this.colors[i * 3 + 2];
    batch.count++;
  }

  private batch(asset: number, variant: number, lod: Lod): Batch {
    const key = asset * 1000 + variant * 10 + lod;
    let batch = this.batches.get(key);
    if (batch) return batch;
    const plan = this.plan.assets[asset];
    const built = this.library.get(plan.asset, variant, lod);
    const capacity = 64;
    const meshes = built.parts.map((part) => {
      const mesh = new InstancedMesh(part.geometry, this.library.materials.get(part.material), capacity);
      mesh.name = `${plan.asset}/${variant}/lod${lod}/${part.material}`;
      mesh.frustumCulled = false; // cells are culled here already
      mesh.castShadow = lod <= plan.shadowLod;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      this.group.add(mesh);
      return mesh;
    });
    batch = {
      meshes, triangles: built.triangles, capacity, count: 0,
      matrices: new Float32Array(capacity * 16), colors: new Float32Array(capacity * 3).fill(1),
    };
    this.batches.set(key, batch);
    return batch;
  }

  private upload(): void {
    let drawCalls = 0;
    for (const batch of this.batches.values()) {
      batch.meshes.forEach((mesh, part) => {
        mesh.count = batch.count;
        mesh.visible = batch.count > 0;
        if (batch.count === 0) return;
        drawCalls += mesh.castShadow ? 2 : 1;
        if (mesh.instanceMatrix.array !== batch.matrices) {
          // Parts of one asset share buffers, so bark and leaves upload once.
          if (part > 0) {
            mesh.instanceMatrix = batch.meshes[0].instanceMatrix;
            mesh.instanceColor = batch.meshes[0].instanceColor;
            return;
          }
          mesh.dispose(); // frees the outgrown GPU buffers; the mesh lives on
          mesh.instanceMatrix = new InstancedBufferAttribute(batch.matrices, 16).setUsage(DynamicDrawUsage);
          mesh.instanceColor = new InstancedBufferAttribute(batch.colors, 3).setUsage(DynamicDrawUsage);
        }
        if (part > 0) return;
        for (const [attribute, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor!, 3]] as const) {
          attribute.clearUpdateRanges();
          attribute.addUpdateRange(0, batch.count * size);
          attribute.needsUpdate = true;
        }
      });
    }
    this.stats.drawCalls = drawCalls;
  }
}
