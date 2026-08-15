/**
 * 生命值组件：玩家与敌人通用。
 */
export class Health {
  readonly max: number;
  current: number;
  /** 无敌标志：为 true 时忽略伤害（用于重生/穿越短暂无敌） */
  invulnerable = false;

  onDamaged?: (amount: number) => void;
  onDeath?: () => void;

  constructor(max: number) {
    this.max = max;
    this.current = max;
  }

  get alive(): boolean {
    return this.current > 0;
  }

  /** 造成伤害，返回是否致死 */
  damage(amount: number): boolean {
    if (!this.alive || this.invulnerable) {
      return false;
    }
    this.current = Math.max(0, this.current - amount);
    this.onDamaged?.(amount);
    if (this.current <= 0) {
      this.onDeath?.();
      return true;
    }
    return false;
  }

  heal(amount: number): void {
    this.current = Math.min(this.max, this.current + amount);
  }

  reset(): void {
    this.current = this.max;
  }
}
