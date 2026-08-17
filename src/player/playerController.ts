import { FreeCamera, Scene, Vector3 } from '@babylonjs/core';
import { InputManager } from '../core/input';
import { WORLD_HALF, heightAt } from '../world/terrain';
import type { WorldCollision } from '../world/collision';
import type { Vehicle } from '../vehicle/vehicle';
import { ViewModel } from './viewmodel';

/**
 * 第一人称控制器：WASD 移动 + 鼠标视角 + 空格跳跃 + 重力。
 * 地面高度直接采样共享地形函数（两战场地形一致，坐标天然同步）。
 * 建筑/载具/树木碰撞由 WorldCollision（简化碰撞体）水平推出解决。
 * 支持驾驶载具：mount 后相机跟随载具，WASD 转为油门/刹车/转向。
 * 持有第一人称视模（枪械/双手/腿部），由移动状态驱动动画。
 */
export class PlayerController {
  readonly camera: FreeCamera;
  /** 第一人称视模（枪械+双手+腿部），供开火后坐与主题切换 */
  readonly viewmodel: ViewModel;

  private readonly input: InputManager;
  private readonly collision: WorldCollision;
  private yaw = 0;
  private pitch = 0;
  private verticalVelocity = 0;
  private grounded = true;
  private mountedVehicle: Vehicle | null = null;
  /** 当前水平移动速度（m/s，0 表示静止，用于视模动画） */
  private currentSpeed = 0;

  readonly eyeHeight = 1.7;
  readonly moveSpeed = 6;
  readonly mouseSensitivity = 0.0022;
  readonly jumpSpeed = 7;
  readonly gravity = 25;
  /** 角色水平碰撞半径（米） */
  readonly collisionRadius = 0.4;

  private readonly _forward = new Vector3();
  private readonly _target = new Vector3();

  constructor(scene: Scene, input: InputManager, collision: WorldCollision) {
    this.input = input;
    this.collision = collision;

    this.camera = new FreeCamera('playerCamera', new Vector3(0, this.eyeHeight, 0), scene);
    this.camera.minZ = 0.1;
    this.camera.maxZ = 2000;
    this.camera.fov = 1.2; // 约 69° 视野
    this.camera.inputs.clear(); // 移除默认输入，完全自定义
    this.camera.setTarget(new Vector3(0, this.eyeHeight, 1));

    this.viewmodel = new ViewModel(scene, this.camera);
  }

  /** 出生/重置于指定坐标（贴合地形 + 推出建筑/载具/树木） */
  spawnAt(x: number, z: number): void {
    this.camera.position.set(x, heightAt(x, z) + this.eyeHeight, z);
    this.collision.resolve(this.camera.position, this.collisionRadius);
    this.verticalVelocity = 0;
    this.grounded = true;
  }

  /** 是否正在驾驶载具 */
  get mounted(): boolean {
    return this.mountedVehicle !== null;
  }

  /** 当前载具速度比例 0~1（未驾驶为 0），供引擎音效 */
  get mountedVehicleSpeed(): number {
    const v = this.mountedVehicle;
    if (!v) {
      return 0;
    }
    return Math.max(0, Math.min(1, v.currentSpeed / v.maxSpeed));
  }

  /** 上车：视角朝向车头，隐藏视模 */
  mount(vehicle: Vehicle): void {
    this.mountedVehicle = vehicle;
    this.verticalVelocity = 0;
    this.grounded = true;
    this.yaw = vehicle.yaw;
    this.pitch = 0;
    this.currentSpeed = 0;
    this.viewmodel.setVisible(false);
  }

  /** 下车：落在车右侧，贴地 + 推出碰撞，恢复视模 */
  unmount(): void {
    const v = this.mountedVehicle;
    if (!v) {
      return;
    }
    this.mountedVehicle = null;
    this.viewmodel.setVisible(true);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);
    this.spawnAt(v.x + rx * 3.4, v.z + rz * 3.4);
  }

  /** 当前准星射线（相机位置 + 视线方向，世界空间） */
  getAimRay(): { origin: Vector3; direction: Vector3 } {
    const origin = this.camera.position.clone();
    const direction = new Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    return { origin, direction };
  }

  update(dt: number): void {
    this.updateLook();
    if (this.mountedVehicle) {
      this.updateMounted(dt);
      return;
    }
    this.updateMove(dt);
    this.updateGravity(dt);
    this.applyCameraTransform();

    // 视模动画：移动速度/贴地状态驱动摆动
    this.viewmodel.update(dt, {
      moving: this.currentSpeed > 0.1,
      grounded: this.grounded,
      speedRatio: this.currentSpeed / this.moveSpeed,
    });
  }

  /** 驾驶中：油门/倒车/转向驱动载具，相机跟随（鼠标仍可环视） */
  private updateMounted(dt: number): void {
    const v = this.mountedVehicle as Vehicle;
    const throttle = this.input.isDown('KeyW');
    const brake = this.input.isDown('KeyS');
    const steer = (this.input.isDown('KeyD') ? 1 : 0) - (this.input.isDown('KeyA') ? 1 : 0);
    v.update(dt, throttle, brake, steer);

    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    this.camera.position.set(v.x + fx * 0.6, v.y + 2.4, v.z + fz * 0.6);
    this.applyCameraTransform();
  }

  private updateLook(): void {
    const { dx, dy } = this.input.consumeMouseDelta();
    this.yaw += dx * this.mouseSensitivity;
    this.pitch -= dy * this.mouseSensitivity;

    const maxPitch = Math.PI / 2 - 0.01;
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch));
  }

  private updateMove(dt: number): void {
    const forwardX = Math.sin(this.yaw);
    const forwardZ = Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    let mx = 0;
    let mz = 0;
    if (this.input.isDown('KeyW')) {
      mx += forwardX;
      mz += forwardZ;
    }
    if (this.input.isDown('KeyS')) {
      mx -= forwardX;
      mz -= forwardZ;
    }
    if (this.input.isDown('KeyD')) {
      mx += rightX;
      mz += rightZ;
    }
    if (this.input.isDown('KeyA')) {
      mx -= rightX;
      mz -= rightZ;
    }

    const len = Math.hypot(mx, mz);
    if (len > 0) {
      this.currentSpeed = this.moveSpeed;
      mx /= len;
      mz /= len;
      const nx = this.camera.position.x + mx * this.moveSpeed * dt;
      const nz = this.camera.position.z + mz * this.moveSpeed * dt;

      // 地图边界钳制（留 100m 缓冲）
      const limit = WORLD_HALF - 100;
      this.camera.position.x = Math.max(-limit, Math.min(limit, nx));
      this.camera.position.z = Math.max(-limit, Math.min(limit, nz));

      // 建筑/载具/树木水平碰撞推出
      this.collision.resolve(this.camera.position, this.collisionRadius);
    } else {
      this.currentSpeed = 0;
    }
  }

  private updateGravity(dt: number): void {
    if (this.input.isDown('Space') && this.grounded) {
      this.verticalVelocity = this.jumpSpeed;
      this.grounded = false;
    }

    this.verticalVelocity -= this.gravity * dt;
    this.camera.position.y += this.verticalVelocity * dt;

    // 地面高度 = 共享地形函数在当前位置的采样（两战场一致 → 坐标同步）
    const groundY = heightAt(this.camera.position.x, this.camera.position.z);
    if (this.camera.position.y <= groundY + this.eyeHeight) {
      this.camera.position.y = groundY + this.eyeHeight;
      this.verticalVelocity = 0;
      this.grounded = true;
    }
  }

  private applyCameraTransform(): void {
    this._forward.set(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    this.camera.position.addToRef(this._forward, this._target);
    this.camera.setTarget(this._target);
  }
}
