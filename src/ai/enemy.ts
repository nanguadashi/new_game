import {
  Color3,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { BattlefieldTheme } from '../assets/themes';
import { heightAt } from '../world/terrain';
import { Health } from '../combat/health';

/** 敌人状态机 */
export type EnemyState = 'patrol' | 'chase' | 'attack';

/** 索敌 / 攻击 / 脱离距离（米） */
const DETECT_RANGE = 45;
const ATTACK_RANGE = 22;
const LOSE_RANGE = 60;
const FIRE_COOLDOWN = 1.1;
const PATROL_SPEED = 1.8;
const CHASE_SPEED = 3.6;

/** 敌人回调：命中玩家时 / 死亡时 */
export interface EnemyCallbacks {
  onFirePlayer: (origin: Vector3) => void;
  onDeath: (enemy: Enemy) => void;
}

/** 材质缓存：同主题敌人共享材质，避免重复创建 */
const materialCache = new Map<string, EnemyMaterials>();
interface EnemyMaterials {
  body: StandardMaterial;
  head: StandardMaterial;
  weapon: StandardMaterial;
  accent: StandardMaterial;
}

function getMaterials(scene: Scene, theme: BattlefieldTheme): EnemyMaterials {
  const cached = materialCache.get(theme.id);
  if (cached) {
    return cached;
  }
  const make = (color: Color3, emissive = 0): StandardMaterial => {
    const m = new StandardMaterial(`enemy_${theme.id}_${color.toHexString()}`, scene);
    m.diffuseColor = color;
    m.specularColor = Color3.Black();
    if (emissive > 0) {
      m.emissiveColor = color.scale(emissive);
    }
    return m;
  };

  const mats: EnemyMaterials = {
    body:
      theme.id === 'ww2'
        ? make(new Color3(0.33, 0.38, 0.28))
        : make(new Color3(0.2, 0.24, 0.3)),
    head:
      theme.id === 'ww2'
        ? make(new Color3(0.72, 0.58, 0.45))
        : make(new Color3(0.4, 0.45, 0.5)),
    weapon:
      theme.id === 'ww2'
        ? make(new Color3(0.18, 0.16, 0.14))
        : make(new Color3(0.3, 0.34, 0.4)),
    accent: make(theme.accent, theme.id === 'future' ? 0.9 : 0),
  };
  materialCache.set(theme.id, mats);
  return mats;
}

/**
 * 敌人：低多边形士兵（身体/头/腿/武器）+ 状态机 AI。
 * 有生命值、可被击杀；能主动索敌、追击、开火并伤害玩家。
 */
export class Enemy {
  readonly root: TransformNode;
  readonly collider: Mesh;
  readonly health = new Health(60);

  state: EnemyState = 'patrol';

  private readonly scene: Scene;
  private readonly theme: BattlefieldTheme;
  private readonly callbacks: EnemyCallbacks;
  private readonly patrolTarget = new Vector3();
  private fireTimer = Math.random() * 0.5;

  constructor(scene: Scene, theme: BattlefieldTheme, x: number, z: number, callbacks: EnemyCallbacks) {
    this.scene = scene;
    this.theme = theme;
    this.callbacks = callbacks;

    const y = heightAt(x, z);
    this.root = new TransformNode(`enemy_root`, scene);
    this.root.position.set(x, y, z);

    const mats = getMaterials(scene, theme);
    this.buildBody(mats);

    // 命中用碰撞盒（不可见，射线检测仍有效）
    this.collider = MeshBuilder.CreateBox(`enemy_collider`, { width: 0.8, height: 1.9, depth: 0.6 }, scene);
    this.collider.isVisible = false;
    this.collider.parent = this.root;
    this.collider.position.y = 0.95;
    this.collider.metadata = this; // 供武器命中后反查敌人

    // 巡逻目标初始随机点
    this.newPatrolTarget();

    this.health.onDeath = () => this.callbacks.onDeath(this);
  }

  /** 武器枪口世界坐标（用于敌人开火特效） */
  private getMuzzle(): Vector3 {
    return new Vector3(this.root.position.x, this.root.position.y + 1.2, this.root.position.z);
  }

  update(dt: number, playerPos: Vector3, playerHealth: Health): void {
    if (!this.health.alive) {
      return;
    }

    // 贴地 + 面向
    const groundY = heightAt(this.root.position.x, this.root.position.z);
    this.root.position.y = groundY;

    const dx = playerPos.x - this.root.position.x;
    const dz = playerPos.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);

    // 状态切换
    if (this.state === 'patrol' && dist < DETECT_RANGE) {
      this.state = 'chase';
    } else if (this.state === 'chase' && dist < ATTACK_RANGE) {
      this.state = 'attack';
    } else if ((this.state === 'chase' || this.state === 'attack') && dist > LOSE_RANGE) {
      this.state = 'patrol';
      this.newPatrolTarget();
    } else if (this.state === 'attack' && dist > ATTACK_RANGE * 1.4) {
      this.state = 'chase';
    }

    // 朝向玩家（索敌/追击/攻击阶段）
    if (this.state !== 'patrol') {
      this.root.rotation.y = Math.atan2(dx, dz);
    }

    // 行为
    if (this.state === 'patrol') {
      this.patrol(dt);
    } else if (this.state === 'chase') {
      this.moveTowards(dx, dz, CHASE_SPEED, dt);
    } else {
      this.attack(dt, playerHealth, dist);
    }
  }

  private patrol(dt: number): void {
    const dx = this.patrolTarget.x - this.root.position.x;
    const dz = this.patrolTarget.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.5) {
      this.newPatrolTarget();
      return;
    }
    this.root.rotation.y = Math.atan2(dx, dz);
    this.moveTowards(dx, dz, PATROL_SPEED, dt);
  }

  private moveTowards(dx: number, dz: number, speed: number, dt: number): void {
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) {
      return;
    }
    const step = speed * dt;
    this.root.position.x += (dx / dist) * step;
    this.root.position.z += (dz / dist) * step;
  }

  private attack(dt: number, playerHealth: Health, dist: number): void {
    this.fireTimer -= dt;
    if (this.fireTimer > 0) {
      return;
    }
    this.fireTimer = FIRE_COOLDOWN;

    this.callbacks.onFirePlayer(this.getMuzzle());

    // 命中概率随距离衰减，近距离更危险
    const hitChance = Math.max(0.2, 1 - dist / ATTACK_RANGE);
    if (Math.random() < hitChance) {
      const damage = 4 + Math.random() * 6;
      playerHealth.damage(damage);
    }
  }

  private newPatrolTarget(): void {
    const angle = Math.random() * Math.PI * 2;
    const radius = 6 + Math.random() * 14;
    this.patrolTarget.set(
      this.root.position.x + Math.cos(angle) * radius,
      0,
      this.root.position.z + Math.sin(angle) * radius,
    );
  }

  dispose(): void {
    // 注意：不销毁材质（材质为同主题敌人共享）
    this.root.dispose(false, false);
  }

  private buildBody(mats: EnemyMaterials): void {
    const body = MeshBuilder.CreateBox(`enemy_body`, { width: 0.55, height: 0.95, depth: 0.35 }, this.scene);
    body.material = mats.body;
    body.parent = this.root;
    body.position.y = 1.2;

    const head = MeshBuilder.CreateBox(`enemy_head`, { width: 0.34, height: 0.34, depth: 0.34 }, this.scene);
    head.material = mats.head;
    head.parent = this.root;
    head.position.y = 1.95;

    for (const [ox, oz] of [
      [-0.15, 0],
      [0.15, 0],
    ]) {
      const leg = MeshBuilder.CreateBox(`enemy_leg`, { width: 0.18, height: 0.9, depth: 0.18 }, this.scene);
      leg.material = mats.body;
      leg.parent = this.root;
      leg.position.set(ox, 0.45, oz);
    }

    // 武器（指向 +Z，与朝向一致）
    const weapon = MeshBuilder.CreateBox(`enemy_weapon`, { width: 0.1, height: 0.12, depth: 0.9 }, this.scene);
    weapon.material = mats.weapon;
    weapon.parent = this.root;
    weapon.position.set(0.25, 1.35, 0.45);

    if (this.theme.id === 'future') {
      // 发光头盔条
      const visor = MeshBuilder.CreateBox(`enemy_visor`, { width: 0.36, height: 0.1, depth: 0.08 }, this.scene);
      visor.material = mats.accent;
      visor.parent = this.root;
      visor.position.set(0, 1.95, 0.17);
    }
  }
}
