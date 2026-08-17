import {
  Color3,
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { BattlefieldTheme } from '../assets/themes';
import { heightAt } from '../world/terrain';
import { Health } from '../combat/health';

/**
 * 敌人：关节式低多边形士兵（髋/肩枢轴驱动四肢）+ 状态机 AI。
 * 动画：走路摆臂、举枪瞄准、开火后坐、死亡倒地；
 * 命中反馈：全身闪白 + 头顶血条（设计文档 §7）。
 */

/** 敌人状态机 */
export type EnemyState = 'patrol' | 'chase' | 'attack' | 'dead';

/** 索敌 / 攻击 / 脱离距离（米） */
const DETECT_RANGE = 45;
const ATTACK_RANGE = 22;
const LOSE_RANGE = 60;
const FIRE_COOLDOWN = 1.1;
const PATROL_SPEED = 1.8;
const CHASE_SPEED = 3.6;

/** 死亡动画总时长（秒），结束后由管理器移除 */
const DEATH_ANIM_DURATION = 1.4;
/** 受击闪白时长（秒） */
const HIT_FLASH_DURATION = 0.09;

/** 敌人回调：命中玩家时 / 死亡时 */
export interface EnemyCallbacks {
  onFirePlayer: (origin: Vector3) => void;
  onDeath: (enemy: Enemy) => void;
}

/** 材质缓存：同主题敌人共享材质（无身份特定着色，可安全共享） */
const materialCache = new Map<string, EnemyMaterials>();
interface EnemyMaterials {
  body: StandardMaterial;
  head: StandardMaterial;
  weapon: StandardMaterial;
  accent: StandardMaterial;
  flash: StandardMaterial;
  barBg: StandardMaterial;
  barFill: StandardMaterial;
}

function getMaterials(scene: Scene, theme: BattlefieldTheme): EnemyMaterials {
  const cached = materialCache.get(theme.id);
  if (cached) {
    return cached;
  }
  const make = (color: Color3, emissive = 0): StandardMaterial => {
    const m = new StandardMaterial(`enemy_${theme.id}_${color.toHexString()}_${emissive}`, scene);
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
    // 受击闪白（共享：只控制可见性，不改成份）
    flash: make(Color3.White(), 1.4),
    // 血条底/填充（共享）
    barBg: make(new Color3(0.45, 0.1, 0.1), 0.4),
    barFill: make(new Color3(0.3, 0.78, 0.35), 0.6),
  };
  materialCache.set(theme.id, mats);
  return mats;
}

function approachAngle(current: number, target: number, dt: number, rate: number): number {
  return current + (target - current) * Math.min(1, dt * rate);
}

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

  // 关节枢轴
  private readonly legL: TransformNode;
  private readonly legR: TransformNode;
  private readonly armL: TransformNode;
  private readonly armR: TransformNode;
  private readonly weaponNode: TransformNode;
  // 命中反馈
  private readonly flashOverlay: Mesh;
  private readonly hpBarBg: Mesh;
  private readonly hpBarFill: Mesh;

  private yaw = 0;
  private walkPhase = Math.random() * 6;
  private recoilT = 0;
  private flashTimer = 0;
  private deathTimer = 0;
  private readonly _quat = new Quaternion();

  constructor(scene: Scene, theme: BattlefieldTheme, x: number, z: number, callbacks: EnemyCallbacks) {
    this.scene = scene;
    this.theme = theme;
    this.callbacks = callbacks;

    const y = heightAt(x, z);
    this.root = new TransformNode('enemy_root', scene);
    this.root.position.set(x, y, z);

    const mats = getMaterials(scene, theme);
    this.buildBody(mats);

    this.legL = this.buildLimb('enemy_leg_l', -0.16, 0.85, 0.16, 0.85, 0.18, mats.body, scene);
    this.legR = this.buildLimb('enemy_leg_r', 0.16, 0.85, 0.16, 0.85, 0.18, mats.body, scene);
    this.armL = this.buildLimb('enemy_arm_l', -0.42, 1.32, 0.13, 0.6, 0.13, mats.body, scene);
    this.armR = this.buildLimb('enemy_arm_r', 0.42, 1.32, 0.13, 0.6, 0.13, mats.body, scene);
    this.weaponNode = this.buildWeapon(scene, mats);

    // 受击闪白覆盖层（躯干+头部范围）
    this.flashOverlay = MeshBuilder.CreateBox('enemy_flash', { width: 0.72, height: 1.3, depth: 0.4 }, scene);
    this.flashOverlay.material = mats.flash;
    this.flashOverlay.material.alpha = 0.85;
    this.flashOverlay.position.y = 1.35;
    this.flashOverlay.isVisible = false;
    this.flashOverlay.isPickable = false;
    this.flashOverlay.parent = this.root;

    // 头顶血条（底 + 填充），受损后显示
    this.hpBarBg = MeshBuilder.CreatePlane('enemy_hp_bg', { width: 0.9, height: 0.09 }, scene);
    this.hpBarBg.material = mats.barBg;
    this.hpBarBg.position.y = 2.3;
    this.hpBarBg.isVisible = false;
    this.hpBarBg.isPickable = false;
    this.hpBarBg.parent = this.root;

    this.hpBarFill = MeshBuilder.CreatePlane('enemy_hp_fill', { width: 0.86, height: 0.05 }, scene);
    this.hpBarFill.material = mats.barFill;
    this.hpBarFill.position.set(0, 2.3, 0.001);
    this.hpBarFill.isVisible = false;
    this.hpBarFill.isPickable = false;
    this.hpBarFill.parent = this.root;

    // 命中用碰撞盒（不可见，射线检测仍有效）
    this.collider = MeshBuilder.CreateBox('enemy_collider', { width: 0.75, height: 1.85, depth: 0.55 }, scene);
    this.collider.isVisible = false;
    this.collider.parent = this.root;
    this.collider.position.y = 0.925;
    this.collider.metadata = this; // 供武器命中后反查敌人

    // 巡逻目标初始随机点
    this.newPatrolTarget();

    // 命中反馈 + 死亡动画
    this.health.onDamaged = () => {
      this.flashOverlay.isVisible = true;
      this.flashTimer = HIT_FLASH_DURATION;
      this.hpBarBg.isVisible = true;
      this.hpBarFill.isVisible = true;
    };
    this.health.onDeath = () => {
      this.state = 'dead';
      this.flashOverlay.isVisible = false;
      this.hpBarBg.isVisible = false;
      this.hpBarFill.isVisible = false;
      this.callbacks.onDeath(this);
    };
  }

  update(dt: number, playerPos: Vector3, playerHealth: Health): void {
    if (!this.health.alive) {
      return;
    }

    // 贴地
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

    // 朝向：索敌/追击/攻击面向玩家，巡逻面向巡逻目标
    if (this.state === 'patrol') {
      this.yaw = Math.atan2(
        this.patrolTarget.x - this.root.position.x,
        this.patrolTarget.z - this.root.position.z,
      );
    } else {
      this.yaw = Math.atan2(dx, dz);
    }

    // 行为
    if (this.state === 'patrol') {
      this.patrol(dt);
    } else if (this.state === 'chase') {
      this.moveTowards(dx, dz, CHASE_SPEED, dt);
      this.updatePose(dt, CHASE_SPEED);
    } else {
      this.attack(dt, playerHealth, dist);
      this.updatePose(dt, 0);
    }

    // 受击闪白计时
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashOverlay.isVisible = false;
      }
    }

    this.updateHpBar(playerPos);
    this.applyFacing();
  }

  /** 死亡动画：向后倒地。返回 true 表示动画结束（管理器可移除） */
  updateDead(dt: number): boolean {
    this.deathTimer += dt;
    const t = Math.min(1, this.deathTimer / 0.55);
    const ease = 1 - (1 - t) * (1 - t); // easeOut
    const fall = ease * Math.PI * 0.47;

    Quaternion.RotationYawPitchRollToRef(this.yaw, -fall, 0, this._quat);
    this.root.rotationQuaternion = this._quat;
    this.root.position.y = heightAt(this.root.position.x, this.root.position.z) - ease * 0.08;

    return this.deathTimer >= DEATH_ANIM_DURATION;
  }

  private patrol(dt: number): void {
    const dx = this.patrolTarget.x - this.root.position.x;
    const dz = this.patrolTarget.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.5) {
      this.newPatrolTarget();
      return;
    }
    this.moveTowards(dx, dz, PATROL_SPEED, dt);
    this.updatePose(dt, PATROL_SPEED);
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
    if (this.fireTimer <= 0) {
      this.fireTimer = FIRE_COOLDOWN;
      this.recoilT = 1;

      // 枪口世界坐标（武器节点跟随右臂）
      this.callbacks.onFirePlayer(this.weaponNode.getAbsolutePosition());

      // 命中概率随距离衰减，近距离更危险
      const hitChance = Math.max(0.2, 1 - dist / ATTACK_RANGE);
      if (Math.random() < hitChance) {
        const damage = 4 + Math.random() * 6;
        playerHealth.damage(damage);
      }
    }
  }

  /** 四肢姿态：走路摆臂 / 举枪瞄准（含开火后坐） */
  private updatePose(dt: number, speed: number): void {
    this.walkPhase += dt * (3.2 + speed * 1.1);
    this.recoilT *= Math.exp(-8 * dt);

    if (this.state === 'attack') {
      // 举枪瞄准：双臂前伸，右臂带后坐
      const bob = Math.sin(this.walkPhase * 0.5) * 0.03;
      this.armL.rotation.x = approachAngle(this.armL.rotation.x, -Math.PI / 2 - 0.28 + bob, dt, 9);
      this.armR.rotation.x = approachAngle(this.armR.rotation.x, -Math.PI / 2 + this.recoilT * 0.3 + bob, dt, 11);
      // 立姿腿部微晃
      this.legL.rotation.x = Math.sin(this.walkPhase) * 0.04;
      this.legR.rotation.x = -Math.sin(this.walkPhase) * 0.04;
    } else {
      // 行走：腿摆 + 反向摆臂
      const moving = speed > 0.1;
      const legAmp = moving ? 0.55 : 0;
      this.legL.rotation.x = approachAngle(this.legL.rotation.x, Math.sin(this.walkPhase) * legAmp, dt, 10);
      this.legR.rotation.x = approachAngle(this.legR.rotation.x, -Math.sin(this.walkPhase) * legAmp, dt, 10);

      const armAmp = moving ? 0.3 : 0;
      this.armL.rotation.x = approachAngle(this.armL.rotation.x, -Math.sin(this.walkPhase) * armAmp, dt, 8);
      this.armR.rotation.x = approachAngle(this.armR.rotation.x, Math.sin(this.walkPhase) * armAmp, dt, 8);
    }
  }

  /** 血条：按血量缩放 + 面向玩家（相机） */
  private updateHpBar(playerPos: Vector3): void {
    if (!this.hpBarFill.isVisible) {
      return;
    }
    const ratio = Math.max(0.05, this.health.current / this.health.max);
    this.hpBarFill.scaling.x = ratio;
    this.hpBarFill.position.x = -0.43 + 0.43 * ratio; // 左对齐收缩

    const ay = Math.atan2(playerPos.x - this.root.position.x, playerPos.z - this.root.position.z);
    const rel = ay - this.yaw; // 父节点带朝向旋转，子节点用相对角
    this.hpBarBg.rotation.y = rel;
    this.hpBarFill.rotation.y = rel;
  }

  private applyFacing(): void {
    Quaternion.RotationYawPitchRollToRef(this.yaw, 0, 0, this._quat);
    this.root.rotationQuaternion = this._quat;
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

  /** 四肢：挂在髋/肩枢轴上、向下延伸的肢体盒 */
  private buildLimb(
    name: string,
    x: number,
    y: number,
    width: number,
    height: number,
    depth: number,
    material: StandardMaterial,
    scene: Scene,
  ): TransformNode {
    const pivot = new TransformNode(`${name}_pivot`, scene);
    pivot.parent = this.root;
    pivot.position.set(x, y, 0);

    const limb = MeshBuilder.CreateBox(name, { width, height, depth }, scene);
    limb.material = material;
    limb.position.y = -height / 2;
    limb.parent = pivot;

    return pivot;
  }

  /** 武器组：挂在右臂末端，local +Z 为枪口方向（随手臂瞄准/摆动） */
  private buildWeapon(scene: Scene, mats: EnemyMaterials): TransformNode {
    const hold = new TransformNode('enemy_weapon_hold', scene);
    hold.parent = this.armR;
    hold.position.set(0, -0.6, 0);
    hold.rotation.x = Math.PI / 2; // 使枪身 +Z 沿手臂方向

    if (this.theme.id === 'ww2') {
      // 栓动步枪：木托 + 枪管
      const stock = MeshBuilder.CreateBox('enemy_wpn_stock', { width: 0.07, height: 0.12, depth: 0.3 }, scene);
      stock.material = mats.weapon;
      stock.position.set(0, 0, 0.05);
      stock.parent = hold;

      const barrel = MeshBuilder.CreateCylinder('enemy_wpn_barrel', { diameter: 0.03, height: 0.42, tessellation: 6 }, scene);
      barrel.material = mats.weapon;
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0, 0.4);
      barrel.parent = hold;
    } else {
      // 未来能量步枪：块状枪身 + 发光条
      const body = MeshBuilder.CreateBox('enemy_wpn_body', { width: 0.08, height: 0.14, depth: 0.5 }, scene);
      body.material = mats.weapon;
      body.position.set(0, 0, 0.12);
      body.parent = hold;

      const glow = MeshBuilder.CreateBox('enemy_wpn_glow', { width: 0.09, height: 0.03, depth: 0.36 }, scene);
      glow.material = mats.accent;
      glow.position.set(0, 0.01, 0.1);
      glow.parent = hold;
    }

    // 左手握持（前护木处，随武器移动）
    const handL = MeshBuilder.CreateBox('enemy_wpn_hand', { width: 0.08, height: 0.1, depth: 0.1 }, scene);
    handL.material = mats.head;
    handL.position.set(0, -0.07, 0.3);
    handL.parent = hold;

    return hold;
  }

  /** 躯干 + 头部 + 头盔 */
  private buildBody(mats: EnemyMaterials): void {
    const torso = MeshBuilder.CreateBox('enemy_torso', { width: 0.6, height: 0.66, depth: 0.34 }, this.scene);
    torso.material = mats.body;
    torso.position.y = 1.06;
    torso.parent = this.root;

    const head = MeshBuilder.CreateBox('enemy_head', { width: 0.3, height: 0.3, depth: 0.3 }, this.scene);
    head.material = mats.head;
    head.position.y = 1.72;
    head.parent = this.root;

    // 头盔：二战钢盔（深色）/ 未来装甲盔
    const helmet = MeshBuilder.CreateBox('enemy_helmet', { width: 0.36, height: 0.16, depth: 0.36 }, this.scene);
    helmet.material = this.theme.id === 'ww2' ? mats.weapon : mats.head;
    helmet.position.y = 1.88;
    helmet.parent = this.root;

    if (this.theme.id === 'future') {
      // 发光护目条
      const visor = MeshBuilder.CreateBox('enemy_visor', { width: 0.32, height: 0.06, depth: 0.06 }, this.scene);
      visor.material = mats.accent;
      visor.position.set(0, 1.74, 0.17);
      visor.parent = this.root;
    }
  }
}
