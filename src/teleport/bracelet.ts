/**
 * 穿越手环：能量 / 冷却 / 自动恢复。
 * 设计文档 §6：
 * - 能量上限 100，每次穿越消耗 20，自动恢复（每秒 +1）
 * - 冷却 60 秒，前置校验「能量 ≥ 20 且不在冷却中」
 * - 手环状态独立于两战场，穿越前后保持
 */
export class Bracelet {
  readonly maxEnergy = 100;
  readonly teleportCost = 20;
  readonly cooldownDuration = 60;
  readonly regenPerSecond = 1;

  /** 当前能量 [0, maxEnergy] */
  energy = this.maxEnergy;
  /** 剩余冷却秒数 [0, cooldownDuration] */
  cooldown = 0;

  get ready(): boolean {
    return this.energy >= this.teleportCost && this.cooldown <= 0;
  }

  /** 尝试穿越：校验通过则扣能量并进入冷却，否则返回失败原因 */
  tryTeleport(): { ok: true } | { ok: false; reason: 'energy' | 'cooldown' } {
    if (this.cooldown > 0) {
      return { ok: false, reason: 'cooldown' };
    }
    if (this.energy < this.teleportCost) {
      return { ok: false, reason: 'energy' };
    }
    this.energy -= this.teleportCost;
    this.cooldown = this.cooldownDuration;
    return { ok: true };
  }

  /** 每帧更新：冷却倒计时 + 能量自动恢复 */
  update(dt: number): void {
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
    }
    if (this.energy < this.maxEnergy) {
      this.energy = Math.min(this.maxEnergy, this.energy + this.regenPerSecond * dt);
    }
  }
}
