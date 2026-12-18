// Static world collision: axis-aligned boxes in a uniform grid. Planes are spheres,
// shots and the camera use swept segments, so nothing tunnels through thin walls.
import * as THREE from 'three';
import { WORLD } from '../config';

export interface Box { min: THREE.Vector3; max: THREE.Vector3; stamp: number; solid: boolean }

const CELL = 8;
const NX = Math.ceil((WORLD.maxX - WORLD.minX) / CELL);
const NZ = Math.ceil((WORLD.maxZ - WORLD.minZ) / CELL);

export class CollisionWorld {
  boxes: Box[] = [];
  private grid: Box[][] = Array.from({ length: NX * NZ }, () => []);
  private stamp = 1;

  private cellRange(minX: number, minZ: number, maxX: number, maxZ: number) {
    const x0 = Math.max(0, Math.floor((minX - WORLD.minX) / CELL));
    const x1 = Math.min(NX - 1, Math.floor((maxX - WORLD.minX) / CELL));
    const z0 = Math.max(0, Math.floor((minZ - WORLD.minZ) / CELL));
    const z1 = Math.min(NZ - 1, Math.floor((maxZ - WORLD.minZ) / CELL));
    return [x0, x1, z0, z1];
  }

  add(min: THREE.Vector3, max: THREE.Vector3) {
    const b: Box = { min: min.clone(), max: max.clone(), stamp: 0, solid: true };
    this.boxes.push(b);
    const [x0, x1, z0, z1] = this.cellRange(min.x, min.z, max.x, max.z);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) this.grid[z * NX + x].push(b);
    return b;
  }

  /** Adds a box from centre + full size. */
  addCentered(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) {
    return this.add(new THREE.Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2), new THREE.Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2));
  }

  private query(minX: number, minZ: number, maxX: number, maxZ: number, cb: (b: Box) => boolean | void) {
    const s = ++this.stamp;
    const [x0, x1, z0, z1] = this.cellRange(minX, minZ, maxX, maxZ);
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const cell = this.grid[z * NX + x];
        for (let i = 0; i < cell.length; i++) {
          const b = cell[i];
          if (b.stamp === s) continue;
          b.stamp = s;
          if (cb(b) === true) return;
        }
      }
  }

  /**
   * Pushes a sphere out of every box it overlaps and out of the room shell.
   * Writes the summed push direction into outNormal; returns the deepest penetration.
   */
  resolveSphere(pos: THREE.Vector3, r: number, outNormal: THREE.Vector3): number {
    outNormal.set(0, 0, 0);
    let deepest = 0;
    this.query(pos.x - r, pos.z - r, pos.x + r, pos.z + r, (b) => {
      const cx = Math.max(b.min.x, Math.min(pos.x, b.max.x));
      const cy = Math.max(b.min.y, Math.min(pos.y, b.max.y));
      const cz = Math.max(b.min.z, Math.min(pos.z, b.max.z));
      let dx = pos.x - cx, dy = pos.y - cy, dz = pos.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r * r) return;
      let pen: number;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        pen = r - d;
        dx /= d; dy /= d; dz /= d;
      } else {
        // centre inside the box: push out along the shallowest axis
        const px = Math.min(pos.x - b.min.x, b.max.x - pos.x);
        const py = Math.min(pos.y - b.min.y, b.max.y - pos.y);
        const pz = Math.min(pos.z - b.min.z, b.max.z - pos.z);
        dx = dy = dz = 0;
        if (px <= py && px <= pz) { dx = pos.x - b.min.x < b.max.x - pos.x ? -1 : 1; pen = px + r; }
        else if (py <= pz) { dy = pos.y - b.min.y < b.max.y - pos.y ? -1 : 1; pen = py + r; }
        else { dz = pos.z - b.min.z < b.max.z - pos.z ? -1 : 1; pen = pz + r; }
      }
      pos.x += dx * pen; pos.y += dy * pen; pos.z += dz * pen;
      outNormal.x += dx; outNormal.y += dy; outNormal.z += dz;
      if (pen > deepest) deepest = pen;
    });
    // room shell
    const shell = (v: number, lo: number, hi: number, axis: 'x' | 'y' | 'z') => {
      if (v < lo + r) { const p = lo + r - v; pos[axis] += p; outNormal[axis] += 1; deepest = Math.max(deepest, p); }
      else if (v > hi - r) { const p = v - (hi - r); pos[axis] -= p; outNormal[axis] -= 1; deepest = Math.max(deepest, p); }
    };
    shell(pos.x, WORLD.minX, WORLD.maxX, 'x');
    shell(pos.y, WORLD.floor, WORLD.ceiling, 'y');
    shell(pos.z, WORLD.minZ, WORLD.maxZ, 'z');
    if (deepest > 0 && outNormal.lengthSq() > 0) outNormal.normalize();
    return deepest;
  }

  /** Earliest hit fraction (0..1) of segment a->b against boxes (expanded by pad), or 1 if clear. */
  segment(a: THREE.Vector3, b: THREE.Vector3, pad = 0): number {
    let best = 1;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    this.query(Math.min(a.x, b.x) - pad, Math.min(a.z, b.z) - pad, Math.max(a.x, b.x) + pad, Math.max(a.z, b.z) + pad, (bx) => {
      let t0 = 0, t1 = best;
      const axes: [number, number, number, number][] = [
        [a.x, dx, bx.min.x - pad, bx.max.x + pad],
        [a.y, dy, bx.min.y - pad, bx.max.y + pad],
        [a.z, dz, bx.min.z - pad, bx.max.z + pad],
      ];
      for (const [o, d, lo, hi] of axes) {
        if (Math.abs(d) < 1e-9) {
          if (o < lo || o > hi) return;
        } else {
          let ta = (lo - o) / d, tb = (hi - o) / d;
          if (ta > tb) { const t = ta; ta = tb; tb = t; }
          if (ta > t0) t0 = ta;
          if (tb < t1) t1 = tb;
          if (t0 > t1) return;
        }
      }
      if (t0 < best) best = t0;
    });
    // room shell
    const shellT = (o: number, d: number, lo: number, hi: number) => {
      if (d < 0 && o + d < lo) best = Math.min(best, (lo - o) / d);
      if (d > 0 && o + d > hi) best = Math.min(best, (hi - o) / d);
    };
    shellT(a.x, dx, WORLD.minX + pad, WORLD.maxX - pad);
    shellT(a.y, dy, WORLD.floor + pad, WORLD.ceiling - pad);
    shellT(a.z, dz, WORLD.minZ + pad, WORLD.maxZ - pad);
    return Math.max(0, best);
  }

  /** True if the point is inside a solid box. */
  inside(p: THREE.Vector3): boolean {
    let hit = false;
    this.query(p.x, p.z, p.x, p.z, (b) => {
      if (p.x > b.min.x && p.x < b.max.x && p.y > b.min.y && p.y < b.max.y && p.z > b.min.z && p.z < b.max.z) { hit = true; return true; }
    });
    return hit;
  }
}
