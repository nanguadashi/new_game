import { Mesh, Ray, Vector3 } from '@babylonjs/core';
import type { Effects } from '../fx/effects';
import { Enemy } from '../ai/enemy';
import type { PlayerController } from '../player/playerController';

/**
 * 玩家武器：左键点射，射线命中检测，播放弹道/枪口/火花特效。
 * 敌人碰撞盒与建筑/载具等阻挡物统一做射线检测，就近命中。
 */
export class Weapon {
  private readonly player: PlayerController;
  private readonly effects: Effects;

  /** 每次真正开火时触发（供视模后坐动画） */
  onFire?: () => void;
  /** 枪口世界坐标提供者（默认取相机前方 0.6m） */
  muzzleProvider?: () => Vector3;

  private fireCooldown = 0;

  readonly fireInterval = 0.12; // 射速（秒）
  readonly range = 400;
  readonly damage = 34;

  constructor(player: PlayerController, effects: Effects) {
    this.player = player;
    this.effects = effects;
  }

  /**
   * 尝试开火（受射速限制）。返回命中的敌人；命中建筑/载具或未命中为 null。
   * blockers 为当前战场的阻挡物 mesh（建筑/载具/据点标记）。
   */
  tryFire(dt: number, enemyColliders: Mesh[], blockers: Mesh[]): Enemy | null {
    this.fireCooldown -= dt;
    if (this.fireCooldown > 0) {
      return null;
    }
    this.fireCooldown = this.fireInterval;

    const { origin, direction } = this.player.getAimRay();
    const muzzle = this.muzzleProvider
      ? this.muzzleProvider()
      : origin.add(direction.scale(0.6));
    this.onFire?.();

    const ray = new Ray(origin, direction, this.range);
    const hits = ray.intersectsMeshes([...enemyColliders, ...blockers], false); // 按距离排序
    const hit = hits[0];
    if (hit && hit.pickedMesh && hit.pickedPoint) {
      const hitPoint = hit.pickedPoint.clone();
      this.effects.spawnTracer(muzzle, hitPoint);
      this.effects.spawnMuzzleFlash(muzzle);
      this.effects.spawnHitSpark(hitPoint);
      // 命中敌人碰撞盒（metadata 为 Enemy），否则视为命中建筑/载具等阻挡物
      return hit.pickedMesh.metadata instanceof Enemy ? hit.pickedMesh.metadata : null;
    }

    // 未命中：弹道线打到最远点
    this.effects.spawnTracer(muzzle, origin.add(direction.scale(this.range)));
    this.effects.spawnMuzzleFlash(muzzle);
    return null;
  }
}
