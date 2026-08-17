import { Mesh, Scene, TransformNode, Vector3 } from '@babylonjs/core';
import type { BattlefieldTheme } from '../assets/themes';
import type { BattlefieldLayout } from '../world/layout';
import { Health } from '../combat/health';
import { Enemy, type EnemyCallbacks } from './enemy';

/**
 * 敌人管理器：管理单个战场内的敌人（生成、更新、死亡清理）。
 * 每个战场各自持有一个实例 → 两战场敌人状态相互独立。
 */
export class EnemyManager {
  private readonly enemies: Enemy[] = [];
  private readonly scene: Scene;
  private readonly theme: BattlefieldTheme;
  private readonly callbacks: EnemyCallbacks;

  constructor(scene: Scene, theme: BattlefieldTheme, root: TransformNode, callbacks: EnemyCallbacks) {
    this.scene = scene;
    this.theme = theme;
    this.callbacks = callbacks;

    // 敌人挂到战场根节点下，随战场整体切换可见性
    // 通过生成后再挂 parent 完成（见 spawn）
    this.root = root;
  }

  private readonly root: TransformNode;

  /** 生成敌人：每个战略点 4 个 + 散布 8 个（共 28 个/战场） */
  spawn(layout: BattlefieldLayout): void {
    for (const p of layout.strategicPoints) {
      for (let i = 0; i < 4; i++) {
        const angle = Math.random() * Math.PI * 2;
        const r = 25 + Math.random() * 40;
        this.createEnemy(p.x + Math.cos(angle) * r, p.z + Math.sin(angle) * r);
      }
    }
    for (let i = 0; i < 8; i++) {
      const x = (Math.random() * 2 - 1) * 3000;
      const z = (Math.random() * 2 - 1) * 3000;
      this.createEnemy(x, z);
    }
  }

  private createEnemy(x: number, z: number): void {
    const enemy = new Enemy(this.scene, this.theme, x, z, this.callbacks);
    enemy.root.parent = this.root;
    this.enemies.push(enemy);
  }

  /** 供武器射线检测的碰撞盒集合 */
  getColliders(): Mesh[] {
    return this.enemies.filter((e) => e.health.alive).map((e) => e.collider);
  }

  aliveCount(): number {
    return this.enemies.filter((e) => e.health.alive).length;
  }

  update(dt: number, playerPos: Vector3, playerHealth: Health): void {
    for (const enemy of this.enemies) {
      if (enemy.health.alive) {
        enemy.update(dt, playerPos, playerHealth);
      }
    }

    // 死亡动画播完后清理
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      if (!enemy.health.alive && enemy.updateDead(dt)) {
        enemy.dispose();
        this.enemies.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const enemy of this.enemies) {
      enemy.dispose();
    }
    this.enemies.length = 0;
  }
}
