import { Mesh, Ray } from '@babylonjs/core';
import type { Effects } from '../fx/effects';
import type { Enemy } from '../ai/enemy';
import type { PlayerController } from '../player/playerController';

/**
 * 玩家武器：左键点射，射线命中检测，播放弹道/枪口/火花特效。
 */
export class Weapon {
  private readonly player: PlayerController;
  private readonly effects: Effects;

  private fireCooldown = 0;

  readonly fireInterval = 0.12; // 射速（秒）
  readonly range = 400;
  readonly damage = 34;

  constructor(player: PlayerController, effects: Effects) {
    this.player = player;
    this.effects = effects;
  }

  /** 尝试开火（受射速限制）。返回命中的敌人，未命中为 null。 */
  tryFire(dt: number, colliders: Mesh[]): Enemy | null {
    this.fireCooldown -= dt;
    if (this.fireCooldown > 0) {
      return null;
    }
    this.fireCooldown = this.fireInterval;

    const { origin, direction } = this.player.getAimRay();
    const muzzle = origin.add(direction.scale(0.6));

    if (colliders.length > 0) {
      const ray = new Ray(origin, direction, this.range);
      const hits = ray.intersectsMeshes(colliders, false); // 按距离排序
      const hit = hits[0];
      if (hit && hit.pickedMesh && hit.pickedPoint) {
        const hitPoint = hit.pickedPoint.clone();
        this.effects.spawnTracer(muzzle, hitPoint);
        this.effects.spawnMuzzleFlash(muzzle);
        this.effects.spawnHitSpark(hitPoint);
        return hit.pickedMesh.metadata as Enemy;
      }
    }

    // 未命中：弹道线打到最远点
    this.effects.spawnTracer(muzzle, origin.add(direction.scale(this.range)));
    this.effects.spawnMuzzleFlash(muzzle);
    return null;
  }
}
