import {
  BackSide,
  FrontSide,
  type BufferAttribute,
  type BufferGeometry,
  type InterleavedBufferAttribute,
  type Ray,
  type Side,
} from 'three';

const FLAT_THRESHOLD = 64;
const LEAF_SIZE = 8;

let traversalStack = new Int32Array(64);
const bvhCache = new WeakMap<BufferGeometry, MeshBVH>();

/** NaN-safe ray-AABB slab test returning entry distance >= 0, or Infinity on miss. */
export function intersectAABB(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  invDx: number,
  invDy: number,
  invDz: number,
  maxT: number,
): number {
  let tmin = -Infinity;
  let tmax = maxT;

  if (dx !== 0) {
    const t1 = (minX - ox) * invDx;
    const t2 = (maxX - ox) * invDx;
    if (t1 < t2) {
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
    } else {
      if (t2 > tmin) tmin = t2;
      if (t1 < tmax) tmax = t1;
    }
  } else if (ox < minX || ox > maxX) {
    return Infinity;
  }

  if (dy !== 0) {
    const t1 = (minY - oy) * invDy;
    const t2 = (maxY - oy) * invDy;
    if (t1 < t2) {
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
    } else {
      if (t2 > tmin) tmin = t2;
      if (t1 < tmax) tmax = t1;
    }
  } else if (oy < minY || oy > maxY) {
    return Infinity;
  }

  if (dz !== 0) {
    const t1 = (minZ - oz) * invDz;
    const t2 = (maxZ - oz) * invDz;
    if (t1 < t2) {
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
    } else {
      if (t2 > tmin) tmin = t2;
      if (t1 < tmax) tmax = t1;
    }
  } else if (oz < minZ || oz > maxZ) {
    return Infinity;
  }

  return tmax >= tmin && tmax >= 0 ? (tmin > 0 ? tmin : 0) : Infinity;
}

/**
 * Compact static AABB BVH with pre-denormalized Float32 vertex positions for fast exact raycasting
 * on quantized (KHR_mesh_quantization) and standard BufferGeometries.
 */
export class MeshBVH {
  private readonly positions: Float32Array;
  private readonly triIndices: Uint32Array;
  /** 6 floats per node: [minX, minY, minZ, maxX, maxY, maxZ]. */
  private readonly bounds: Float32Array;
  /** 2 ints per node: internal=[left, right>0], leaf=[triStart, -triCount]. */
  private readonly meta: Int32Array;

  constructor(geometry: BufferGeometry) {
    const posAttr = geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute | undefined;
    if (!posAttr || posAttr.count === 0) {
      this.positions = new Float32Array(0);
      this.triIndices = new Uint32Array(0);
      this.bounds = new Float32Array(0);
      this.meta = new Int32Array(0);
      return;
    }

    const vertCount = posAttr.count;
    let positions: Float32Array;
    if (
      !(posAttr as InterleavedBufferAttribute).isInterleavedBufferAttribute &&
      !posAttr.normalized &&
      posAttr.array instanceof Float32Array &&
      posAttr.itemSize === 3
    ) {
      positions = posAttr.array;
    } else {
      positions = new Float32Array(vertCount * 3);
      for (let i = 0; i < vertCount; i++) {
        const o = i * 3;
        positions[o] = posAttr.getX(i);
        positions[o + 1] = posAttr.getY(i);
        positions[o + 2] = posAttr.getZ(i);
      }
    }
    this.positions = positions;

    const indexAttr = geometry.index;
    const rangeStart = Math.max(0, geometry.drawRange.start);
    const totalVerts = indexAttr ? indexAttr.count : vertCount;
    const rangeEnd = Math.min(totalVerts, geometry.drawRange.start + geometry.drawRange.count);
    const triCount = Math.max(0, Math.floor((rangeEnd - rangeStart) / 3));

    if (triCount === 0) {
      this.triIndices = new Uint32Array(0);
      this.bounds = new Float32Array(0);
      this.meta = new Int32Array(0);
      return;
    }

    const rawIdx = new Uint32Array(triCount * 3);
    if (indexAttr) {
      const src = indexAttr.array;
      for (let i = 0; i < triCount * 3; i++) rawIdx[i] = src[rangeStart + i];
    } else {
      for (let i = 0; i < triCount * 3; i++) rawIdx[i] = rangeStart + i;
    }

    if (triCount <= FLAT_THRESHOLD) {
      let minX = Infinity,
        minY = Infinity,
        minZ = Infinity;
      let maxX = -Infinity,
        maxY = -Infinity,
        maxZ = -Infinity;
      for (let i = 0; i < triCount * 3; i++) {
        const o = rawIdx[i] * 3;
        const x = positions[o],
          y = positions[o + 1],
          z = positions[o + 2];
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
      }
      this.triIndices = rawIdx;
      this.bounds = new Float32Array([minX, minY, minZ, maxX, maxY, maxZ]);
      this.meta = new Int32Array([0, -triCount]);
      return;
    }

    const triBounds = new Float32Array(triCount * 6);
    const centroids = new Float32Array(triCount * 3);
    const triOrder = new Uint32Array(triCount);
    for (let t = 0; t < triCount; t++) {
      triOrder[t] = t;
      const k = t * 3;
      const i0 = rawIdx[k] * 3,
        i1 = rawIdx[k + 1] * 3,
        i2 = rawIdx[k + 2] * 3;
      const x0 = positions[i0],
        y0 = positions[i0 + 1],
        z0 = positions[i0 + 2];
      const x1 = positions[i1],
        y1 = positions[i1 + 1],
        z1 = positions[i1 + 2];
      const x2 = positions[i2],
        y2 = positions[i2 + 1],
        z2 = positions[i2 + 2];
      const minX = x0 < x1 ? (x0 < x2 ? x0 : x2) : x1 < x2 ? x1 : x2;
      const minY = y0 < y1 ? (y0 < y2 ? y0 : y2) : y1 < y2 ? y1 : y2;
      const minZ = z0 < z1 ? (z0 < z2 ? z0 : z2) : z1 < z2 ? z1 : z2;
      const maxX = x0 > x1 ? (x0 > x2 ? x0 : x2) : x1 > x2 ? x1 : x2;
      const maxY = y0 > y1 ? (y0 > y2 ? y0 : y2) : y1 > y2 ? y1 : y2;
      const maxZ = z0 > z1 ? (z0 > z2 ? z0 : z2) : z1 > z2 ? z1 : z2;
      const tb = t * 6;
      triBounds[tb] = minX;
      triBounds[tb + 1] = minY;
      triBounds[tb + 2] = minZ;
      triBounds[tb + 3] = maxX;
      triBounds[tb + 4] = maxY;
      triBounds[tb + 5] = maxZ;
      centroids[k] = 0.5 * (minX + maxX);
      centroids[k + 1] = 0.5 * (minY + maxY);
      centroids[k + 2] = 0.5 * (minZ + maxZ);
    }

    const maxNodes = 2 * triCount;
    const bounds = new Float32Array(maxNodes * 6);
    const meta = new Int32Array(maxNodes * 2);
    let nodeCount = 0;

    const build = (start: number, end: number): number => {
      const node = nodeCount++;
      let minX = Infinity,
        minY = Infinity,
        minZ = Infinity;
      let maxX = -Infinity,
        maxY = -Infinity,
        maxZ = -Infinity;
      let cMinX = Infinity,
        cMinY = Infinity,
        cMinZ = Infinity;
      let cMaxX = -Infinity,
        cMaxY = -Infinity,
        cMaxZ = -Infinity;

      for (let i = start; i < end; i++) {
        const t = triOrder[i];
        const tb = t * 6;
        if (triBounds[tb] < minX) minX = triBounds[tb];
        if (triBounds[tb + 1] < minY) minY = triBounds[tb + 1];
        if (triBounds[tb + 2] < minZ) minZ = triBounds[tb + 2];
        if (triBounds[tb + 3] > maxX) maxX = triBounds[tb + 3];
        if (triBounds[tb + 4] > maxY) maxY = triBounds[tb + 4];
        if (triBounds[tb + 5] > maxZ) maxZ = triBounds[tb + 5];

        const tc = t * 3;
        const cx = centroids[tc],
          cy = centroids[tc + 1],
          cz = centroids[tc + 2];
        if (cx < cMinX) cMinX = cx;
        if (cy < cMinY) cMinY = cy;
        if (cz < cMinZ) cMinZ = cz;
        if (cx > cMaxX) cMaxX = cx;
        if (cy > cMaxY) cMaxY = cy;
        if (cz > cMaxZ) cMaxZ = cz;
      }

      const bo = node * 6;
      bounds[bo] = minX;
      bounds[bo + 1] = minY;
      bounds[bo + 2] = minZ;
      bounds[bo + 3] = maxX;
      bounds[bo + 4] = maxY;
      bounds[bo + 5] = maxZ;

      const count = end - start;
      if (count <= LEAF_SIZE) {
        meta[node * 2] = start;
        meta[node * 2 + 1] = -count;
        return node;
      }

      const ex = cMaxX - cMinX,
        ey = cMaxY - cMinY,
        ez = cMaxZ - cMinZ;
      const axis = ey > ex && ey >= ez ? 1 : ez > ex && ez > ey ? 2 : 0;
      const mid = axis === 0 ? 0.5 * (cMinX + cMaxX) : axis === 1 ? 0.5 * (cMinY + cMaxY) : 0.5 * (cMinZ + cMaxZ);

      let i = start;
      let j = end - 1;
      while (i <= j) {
        if (centroids[triOrder[i] * 3 + axis] < mid) {
          i++;
        } else {
          const tmp = triOrder[i];
          triOrder[i] = triOrder[j];
          triOrder[j] = tmp;
          j--;
        }
      }
      const split = i === start || i === end ? (start + end) >> 1 : i;
      meta[node * 2] = build(start, split);
      meta[node * 2 + 1] = build(split, end);
      return node;
    };

    build(0, triCount);

    const triIndices = new Uint32Array(triCount * 3);
    for (let i = 0; i < triCount; i++) {
      const src = triOrder[i] * 3;
      const dst = i * 3;
      triIndices[dst] = rawIdx[src];
      triIndices[dst + 1] = rawIdx[src + 1];
      triIndices[dst + 2] = rawIdx[src + 2];
    }
    this.triIndices = triIndices;
    this.bounds = bounds.slice(0, nodeCount * 6);
    this.meta = meta.slice(0, nodeCount * 2);
  }

  /**
   * Intersects a local-space ray against the BVH.
   * Returns the closest local hit distance `t` in `[minT, maxT)`, or `Infinity` if no hit.
   */
  raycast(ray: Ray, side: Side = FrontSide, minT = 0, maxT = Infinity): number {
    const { bounds, meta, positions, triIndices } = this;
    if (bounds.length === 0) return Infinity;

    const ox = ray.origin.x,
      oy = ray.origin.y,
      oz = ray.origin.z;
    const dx = ray.direction.x,
      dy = ray.direction.y,
      dz = ray.direction.z;
    const invDx = 1 / dx,
      invDy = 1 / dy,
      invDz = 1 / dz;

    let bestT = maxT;
    if (
      intersectAABB(
        bounds[0],
        bounds[1],
        bounds[2],
        bounds[3],
        bounds[4],
        bounds[5],
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        invDx,
        invDy,
        invDz,
        bestT,
      ) >= bestT
    ) {
      return Infinity;
    }

    let sp = 0;
    traversalStack[sp++] = 0;

    while (sp > 0) {
      const node = traversalStack[--sp];
      const m0 = meta[node * 2];
      const m1 = meta[node * 2 + 1];

      if (m1 < 0) {
        const end = (m0 - m1) * 3;
        for (let k = m0 * 3; k < end; k += 3) {
          const i0 = triIndices[k] * 3;
          const i1 = triIndices[k + 1] * 3;
          const i2 = triIndices[k + 2] * 3;
          const ax = positions[i0],
            ay = positions[i0 + 1],
            az = positions[i0 + 2];
          const e1x = positions[i1] - ax,
            e1y = positions[i1 + 1] - ay,
            e1z = positions[i1 + 2] - az;
          const e2x = positions[i2] - ax,
            e2y = positions[i2 + 1] - ay,
            e2z = positions[i2 + 2] - az;

          const nx = e1y * e2z - e1z * e2y;
          const ny = e1z * e2x - e1x * e2z;
          const nz = e1x * e2y - e1y * e2x;

          let DdN = dx * nx + dy * ny + dz * nz;
          let sign: number;
          if (DdN > 0) {
            if (side === FrontSide) continue;
            sign = 1;
          } else if (DdN < 0) {
            if (side === BackSide) continue;
            sign = -1;
            DdN = -DdN;
          } else {
            continue;
          }

          const qx = ox - ax,
            qy = oy - ay,
            qz = oz - az;

          const cx1 = qy * e2z - qz * e2y;
          const cy1 = qz * e2x - qx * e2z;
          const cz1 = qx * e2y - qy * e2x;
          const DdQxE2 = sign * (dx * cx1 + dy * cy1 + dz * cz1);
          if (DdQxE2 < 0) continue;

          const cx2 = e1y * qz - e1z * qy;
          const cy2 = e1z * qx - e1x * qz;
          const cz2 = e1x * qy - e1y * qx;
          const DdE1xQ = sign * (dx * cx2 + dy * cy2 + dz * cz2);
          if (DdE1xQ < 0) continue;

          if (DdQxE2 + DdE1xQ > DdN) continue;

          const QdN = -sign * (qx * nx + qy * ny + qz * nz);
          if (QdN < 0) continue;

          const t = QdN / DdN;
          if (t >= minT && t < bestT) bestT = t;
        }
      } else {
        const lo = m0 * 6;
        const ro = m1 * 6;
        const tL = intersectAABB(
          bounds[lo],
          bounds[lo + 1],
          bounds[lo + 2],
          bounds[lo + 3],
          bounds[lo + 4],
          bounds[lo + 5],
          ox,
          oy,
          oz,
          dx,
          dy,
          dz,
          invDx,
          invDy,
          invDz,
          bestT,
        );
        const tR = intersectAABB(
          bounds[ro],
          bounds[ro + 1],
          bounds[ro + 2],
          bounds[ro + 3],
          bounds[ro + 4],
          bounds[ro + 5],
          ox,
          oy,
          oz,
          dx,
          dy,
          dz,
          invDx,
          invDy,
          invDz,
          bestT,
        );

        if (sp + 2 > traversalStack.length) {
          const grown = new Int32Array(traversalStack.length * 2);
          grown.set(traversalStack);
          traversalStack = grown;
        }
        if (tL < bestT && tR < bestT) {
          if (tL <= tR) {
            traversalStack[sp++] = m1;
            traversalStack[sp++] = m0;
          } else {
            traversalStack[sp++] = m0;
            traversalStack[sp++] = m1;
          }
        } else if (tL < bestT) {
          traversalStack[sp++] = m0;
        } else if (tR < bestT) {
          traversalStack[sp++] = m1;
        }
      }
    }

    return bestT < maxT ? bestT : Infinity;
  }
}

/** Lazily builds and caches a MeshBVH for the given geometry. */
export function getGeometryBVH(geometry: BufferGeometry): MeshBVH {
  let bvh = bvhCache.get(geometry);
  if (!bvh) {
    bvh = new MeshBVH(geometry);
    bvhCache.set(geometry, bvh);
  }
  return bvh;
}
