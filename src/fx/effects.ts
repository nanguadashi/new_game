import {
  Color3,
  Color4,
  MeshBuilder,
  ParticleSystem,
  Scene,
  SphereParticleEmitter,
  Vector3,
} from '@babylonjs/core';

/**
 * 战斗特效：弹道线、枪口火光、命中火花（低多边形粒子）。
 * 临时粒子系统在 burst 结束后自动 dispose。
 */
export class Effects {
  private readonly scene: Scene;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  /** 弹道线：短促的亮线（从枪口到命中点） */
  spawnTracer(from: Vector3, to: Vector3): void {
    const line = MeshBuilder.CreateLines(
      'tracer',
      {
        points: [from, to],
        colors: [new Color4(1, 1, 0.85, 1), new Color4(1, 1, 0.85, 0)],
      },
      this.scene,
    );
    window.setTimeout(() => line.dispose(), 60);
  }

  /** 枪口火光（黄白粒子） */
  spawnMuzzleFlash(position: Vector3): void {
    this.burst(position, new Color3(1, 0.85, 0.4), 12, 3, 0.12);
  }

  /** 命中火花（橙黄粒子） */
  spawnHitSpark(position: Vector3): void {
    this.burst(position, new Color3(1, 0.6, 0.2), 16, 4, 0.15);
  }

  private burst(position: Vector3, color: Color3, count: number, power: number, size: number): void {
    const ps = new ParticleSystem(`fx_${Date.now()}_${Math.random().toFixed(4)}`, count, this.scene);
    ps.emitter = position.clone();
    ps.particleEmitterType = new SphereParticleEmitter(0.05);
    ps.color1 = new Color4(color.r, color.g, color.b, 1);
    ps.color2 = new Color4(color.r, color.g, color.b, 1);
    ps.colorDead = new Color4(color.r, color.g, color.b, 0);
    ps.minSize = size;
    ps.maxSize = size * 1.6;
    ps.minLifeTime = 0.08;
    ps.maxLifeTime = 0.28;
    ps.emitRate = count;
    ps.minEmitPower = power;
    ps.maxEmitPower = power * 1.2;
    ps.gravity = new Vector3(0, -9, 0);
    ps.targetStopDuration = 0.15;
    ps.start();
    window.setTimeout(() => {
      ps.stop();
      ps.dispose();
    }, 450);
  }
}
