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
import { WORLD_HALF, heightAt } from '../world/terrain';
import type { WorldCollision } from '../world/collision';

/**
 * 可驾驶载具：二战吉普 / 未来悬浮车（按主题构建）。
 * 简化驾驶物理：油门/倒车 + 速度比例转向 + 地形贴合（俯仰/侧倾）+ 建筑撞停。
 * 载具挂在所属战场根节点下，未驾驶时保持原位 → 两战场载具状态各自独立。
 */

/** 材质缓存：同主题载具共享，避免重复创建 */
const materialCache = new Map<string, VehicleMaterials>();
interface VehicleMaterials {
  body: StandardMaterial;
  detail: StandardMaterial;
}

function getMaterials(scene: Scene, theme: BattlefieldTheme): VehicleMaterials {
  const cached = materialCache.get(theme.id);
  if (cached) {
    return cached;
  }
  const make = (name: string, color: Color3, emissive = 0): StandardMaterial => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = color;
    m.specularColor = Color3.Black();
    if (emissive > 0) {
      m.emissiveColor = color.scale(emissive);
    }
    return m;
  };

  const mats: VehicleMaterials =
    theme.id === 'ww2'
      ? {
          body: make('vehBody_ww2', new Color3(0.32, 0.36, 0.22)),
          detail: make('vehDetail_ww2', new Color3(0.12, 0.12, 0.12)),
        }
      : {
          body: make('vehBody_future', new Color3(0.55, 0.6, 0.68)),
          detail: make('vehDetail_future', theme.accent, 0.8),
        };
  materialCache.set(theme.id, mats);
  return mats;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class Vehicle {
  readonly root: TransformNode;
  /** 视觉 mesh（供子弹阻挡射线检测） */
  readonly meshes: Mesh[] = [];

  /** 自碰撞半径（对建筑求解用） */
  readonly radius = 1.9;
  /** 阻挡玩家（步行）的圆形半径 */
  readonly playerBlockRadius = 2.4;

  readonly maxSpeed = 20;
  private readonly reverseMaxSpeed = 8;
  private readonly accel = 9;
  private readonly brakeDecel = 18;
  private readonly drag = 4;
  private readonly turnRate = 1.5;

  private speed = 0;
  private yawValue = 0;

  private readonly collision: WorldCollision;
  private readonly _quat = new Quaternion();

  constructor(
    scene: Scene,
    theme: BattlefieldTheme,
    x: number,
    z: number,
    rotationY: number,
    collision: WorldCollision,
  ) {
    this.collision = collision;
    this.yawValue = rotationY;

    this.root = new TransformNode(`vehicle_${theme.id}_${Math.round(x)}_${Math.round(z)}`, scene);
    const y = heightAt(x, z);
    this.root.position.set(x, y, z);
    this.buildModel(scene, theme);

    // 出生时若与建筑重叠，推出到建筑外（之后静止不动）
    this.collision.resolveBuildings(this.root.position, this.radius);
    this.alignToTerrain();
  }

  get position(): Vector3 {
    return this.root.position;
  }

  get x(): number {
    return this.root.position.x;
  }

  get z(): number {
    return this.root.position.z;
  }

  get y(): number {
    return this.root.position.y;
  }

  get yaw(): number {
    return this.yawValue;
  }

  /** 当前前向速度（m/s，负为倒车），供引擎音效等 */
  get currentSpeed(): number {
    return this.speed;
  }

  /** 每帧驾驶更新（仅在被驾驶时由 PlayerController 调用） */
  update(dt: number, throttle: boolean, brake: boolean, steer: number): void {
    // 油门 / 倒车 / 自然减速
    if (throttle && !brake) {
      this.speed = Math.min(this.maxSpeed, this.speed + this.accel * dt);
    } else if (brake && !throttle) {
      if (this.speed > 0.2) {
        this.speed = Math.max(0, this.speed - this.brakeDecel * dt);
      } else {
        this.speed = Math.max(-this.reverseMaxSpeed, this.speed - this.brakeDecel * 0.6 * dt);
      }
    } else if (this.speed > 0) {
      this.speed = Math.max(0, this.speed - this.drag * dt);
    } else {
      this.speed = Math.min(0, this.speed + this.drag * dt);
    }

    // 转向：速度越大转得越快，倒车时反向
    if (steer !== 0 && Math.abs(this.speed) > 0.3) {
      const dir = this.speed > 0 ? 1 : -1;
      this.yawValue += steer * this.turnRate * dt * Math.min(1, Math.abs(this.speed) / this.maxSpeed) * dir;
    }

    // 移动 + 边界钳制
    const fx = Math.sin(this.yawValue);
    const fz = Math.cos(this.yawValue);
    const targetX = this.x + fx * this.speed * dt;
    const targetZ = this.z + fz * this.speed * dt;
    const limit = WORLD_HALF - 50;
    this.root.position.x = clamp(targetX, -limit, limit);
    this.root.position.z = clamp(targetZ, -limit, limit);

    // 建筑碰撞：被推出（或撞到边界被钳制）即撞停
    this.collision.resolveBuildings(this.root.position, this.radius);
    if (Math.abs(this.root.position.x - targetX) > 0.01 || Math.abs(this.root.position.z - targetZ) > 0.01) {
      this.speed = 0;
    }

    this.alignToTerrain();
  }

  /** 贴地 + 按地形坡度设置俯仰/侧倾 */
  private alignToTerrain(): void {
    const fx = Math.sin(this.yawValue);
    const fz = Math.cos(this.yawValue);
    const rx = Math.cos(this.yawValue);
    const rz = -Math.sin(this.yawValue);

    const hF = heightAt(this.x + fx * 2.2, this.z + fz * 2.2);
    const hB = heightAt(this.x - fx * 2.2, this.z - fz * 2.2);
    const hR = heightAt(this.x + rx * 2.0, this.z + rz * 2.0);
    const hL = heightAt(this.x - rx * 2.0, this.z - rz * 2.0);

    this.root.position.y = heightAt(this.x, this.z);
    const pitch = Math.atan2(hB - hF, 4.4);
    const roll = Math.atan2(hR - hL, 4.0);
    Quaternion.RotationYawPitchRollToRef(this.yawValue, pitch, roll, this._quat);
    this.root.rotationQuaternion = this._quat;
  }

  /** 低多边形模型（局部坐标，原点在车底中心） */
  private buildModel(scene: Scene, theme: BattlefieldTheme): void {
    const mats = getMaterials(scene, theme);

    const body = MeshBuilder.CreateBox('veh_body', { width: 2.2, depth: 4.5, height: 1.2 }, scene);
    body.material = mats.body;
    body.position.y = theme.id === 'ww2' ? 1.0 : 1.6;
    body.parent = this.root;
    this.meshes.push(body);

    const cabin = MeshBuilder.CreateBox('veh_cabin', { width: 2.0, depth: 1.8, height: 1.0 }, scene);
    cabin.material = mats.body;
    cabin.position.set(0, theme.id === 'ww2' ? 2.1 : 2.6, 0.6);
    cabin.parent = this.root;
    this.meshes.push(cabin);

    if (theme.id === 'ww2') {
      // 四个轮子
      for (const [ox, oz] of [
        [-1.1, 1.5],
        [1.1, 1.5],
        [-1.1, -1.5],
        [1.1, -1.5],
      ]) {
        const wheel = MeshBuilder.CreateCylinder('veh_wheel', { diameter: 1.0, height: 0.5, tessellation: 8 }, scene);
        wheel.material = mats.detail;
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(ox, 0.5, oz);
        wheel.parent = this.root;
        this.meshes.push(wheel);
      }
    } else {
      // 发光悬浮底盘
      const hover = MeshBuilder.CreateBox('veh_hover', { width: 2.0, depth: 4.0, height: 0.3 }, scene);
      hover.material = mats.detail;
      hover.position.y = 0.9;
      hover.parent = this.root;
      this.meshes.push(hover);
    }
  }
}
