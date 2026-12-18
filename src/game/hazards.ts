// Coffee splash zones, desk-fan / AC-vent wind tunnels and ceiling-fan downdrafts.
import * as THREE from 'three';
import type { Player } from '../flight/player';
import type { Effects } from '../scene/effects';
import type { Office } from '../scene/office';

export interface HazardEvents {
  splashed(fresh: boolean): void;
  eruption(pos: THREE.Vector3, near: boolean): void;
  windTunnel(kind: 'fan' | 'vent', dried: boolean): void;
}

const tmp = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);

export function updateHazards(dt: number, office: Office, player: Player, fx: Effects, ev: HazardEvents) {
  const p = player.pos;
  // ---- coffee eruptions
  for (const h of office.hazards) {
    h.timer -= dt;
    if (h.active > 0) {
      h.active -= dt;
      if (Math.random() < dt * 40) {
        tmp.copy(h.pos);
        tmp.y += 0.2;
        fx.emit('coffee', tmp, 4, up, 0.35);
      }
      if (Math.random() < dt * 10) {
        tmp.copy(h.pos);
        tmp.y += 1 + Math.random() * 3;
        fx.emit('steam', tmp, 1, up, 0.4);
      }
      // is the plane inside the splash column?
      const dx = p.x - h.pos.x, dz = p.z - h.pos.z;
      if (player.alive && dx * dx + dz * dz < h.radius * h.radius && p.y > h.pos.y - 0.5 && p.y < h.pos.y + h.height) {
        const fresh = player.makeWet();
        if (fresh) {
          fx.emit('coffee', p, 22, up, 1);
          ev.splashed(true);
        }
      }
    } else if (h.timer < 0.9 && h.timer > 0) {
      if (!h.warn) {
        h.warn = true;
      }
      if (Math.random() < dt * 25) {
        tmp.copy(h.pos);
        tmp.y += 0.1;
        fx.emit('bubble', tmp, 1, up, 0.6);
      }
    } else if (h.timer <= 0) {
      h.active = 1.0;
      h.warn = false;
      h.timer = h.period + 1.0;
      tmp.copy(h.pos);
      tmp.y += 0.3;
      fx.emit('coffee', tmp, 26, up, 0.5);
      fx.emit('steam', tmp, 6, up, 0.6);
      ev.eruption(h.pos, h.pos.distanceToSquared(p) < 400);
    } else if (Math.random() < dt * 0.8) {
      tmp.copy(h.pos);
      tmp.y += 0.4;
      fx.emit('steam', tmp, 1, up, 0.3);
    }
  }

  // ---- wind tunnels: dry the paper and slingshot forward
  for (const t of office.tunnels) {
    t.cooldown = Math.max(0, t.cooldown - dt);
    if (t.cooldown > 0 || !player.alive) continue;
    tmp.subVectors(p, t.origin);
    const along = tmp.dot(t.dir);
    if (along < -0.5 || along > t.length) continue;
    tmp.addScaledVector(t.dir, -along);
    const r = t.radius * (0.8 + 0.35 * (along / t.length));
    if (tmp.lengthSq() > r * r) continue;
    t.cooldown = 1.2;
    const wasWet = player.wet;
    if (wasWet) {
      player.dry();
      fx.emit('dry', p, 26);
      fx.emit('steam', p, 12, up, 0.8);
    } else {
      fx.emit('dry', p, 8);
    }
    player.launch(t.kind, t.dir);
    ev.windTunnel(t.kind, wasWet);
  }

  // ---- ceiling fan downdrafts push the plane toward the floor
  player.downdraft = 0;
  for (const d of office.downdrafts) {
    const dx = p.x - d.pos.x, dz = p.z - d.pos.z;
    if (dx * dx + dz * dz < d.radius * d.radius && p.y < d.top) player.downdraft = 5.5;
  }
}
