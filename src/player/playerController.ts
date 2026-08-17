import { FreeCamera, Scene, Vector3 } from '@babylonjs/core';
import { InputManager } from '../core/input';
import { WORLD_HALF, heightAt } from '../world/terrain';
import type { WorldCollision } from '../world/collision';

/**
 * 第一人称控制器：WASD 移动 + 鼠标视角 + 空格跳跃 + 重力。
 * 地面高度直接采样共享地形函数（两战场地形一致，坐标天然同步）。
 * 建筑/载具/树木碰撞由 WorldCollision（简化碰撞体）水平推出解决。
 */
export class PlayerController {
  readonly camera: FreeCamera;

  private readonly input: InputManager;
  private readonly collision: WorldCollision;
  private yaw = 0;
  private pitch = 0;
  private verticalVelocity = 0;
  private grounded = true;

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
  }

  /** 出生/重置于指定坐标（贴合地形 + 推出建筑/载具/树木） */
  spawnAt(x: number, z: number): void {
    this.camera.position.set(x, heightAt(x, z) + this.eyeHeight, z);
    this.collision.resolve(this.camera.position, this.collisionRadius);
    this.verticalVelocity = 0;
    this.grounded = true;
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
    this.updateMove(dt);
    this.updateGravity(dt);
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
