import { FreeCamera, Scene, Vector3 } from '@babylonjs/core';
import { InputManager } from '../core/input';

/**
 * 第一人称控制器：WASD 移动 + 鼠标视角 + 空格跳跃 + 重力。
 * 里程碑 1 使用平坦地面（y=0）的简化碰撞，后续接入 Havok 碰撞体。
 */
export class PlayerController {
  readonly camera: FreeCamera;

  private readonly input: InputManager;
  private yaw = 0;
  private pitch = 0;
  private verticalVelocity = 0;
  private grounded = true;

  readonly eyeHeight = 1.7;
  readonly moveSpeed = 6;
  readonly mouseSensitivity = 0.0022;
  readonly jumpSpeed = 7;
  readonly gravity = 25;
  readonly groundY = 0;

  private readonly _forward = new Vector3();
  private readonly _target = new Vector3();

  constructor(scene: Scene, input: InputManager) {
    this.input = input;

    this.camera = new FreeCamera('playerCamera', new Vector3(0, this.eyeHeight, 0), scene);
    this.camera.minZ = 0.1;
    this.camera.maxZ = 2000;
    this.camera.fov = 1.2; // 约 69° 视野
    this.camera.inputs.clear(); // 移除默认输入，完全自定义
    this.camera.setTarget(new Vector3(0, this.eyeHeight, 1));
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
      this.camera.position.x += mx * this.moveSpeed * dt;
      this.camera.position.z += mz * this.moveSpeed * dt;
    }
  }

  private updateGravity(dt: number): void {
    if (this.input.isDown('Space') && this.grounded) {
      this.verticalVelocity = this.jumpSpeed;
      this.grounded = false;
    }

    this.verticalVelocity -= this.gravity * dt;
    this.camera.position.y += this.verticalVelocity * dt;

    if (this.camera.position.y <= this.groundY + this.eyeHeight) {
      this.camera.position.y = this.groundY + this.eyeHeight;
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
