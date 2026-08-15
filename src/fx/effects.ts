import {
  Color3,
  Color4,
  CylinderParticleEmitter,
  MeshBuilder,
  ParticleSystem,
  Scene,
  SphereParticleEmitter,
  StandardMaterial,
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

  /**
   * 穿越光柱：发光柱体（扩张 + 淡出）+ 上升粒子。
   * 挂在场景根节点下（不随战场根切换），横跨切换前后两个战场。
   */
  spawnTeleportBeam(basePosition: Vector3, color: Color3): void {
    const beam = MeshBuilder.CreateCylinder(
      `teleport_beam_${Date.now()}`,
      { diameter: 2.2, height: 55, tessellation: 12 },
      this.scene,
    );
    beam.position = basePosition.add(new Vector3(0, 27.5, 0));
    beam.isPickable = false;

    const mat = new StandardMaterial(`teleportBeamMat_${Date.now()}`, this.scene);
    mat.diffuseColor = Color3.Black();
    mat.emissiveColor = color.scale(1.6);
    mat.alpha = 0.55;
    beam.material = mat;

    // 上升粒子（从柱底向上喷发）
    const ps = new ParticleSystem(`teleport_beam_ps_${Date.now()}`, 160, this.scene);
    ps.particleEmitterType = new CylinderParticleEmitter(1.6, 0.3, 0.4, 0);
    ps.emitter = basePosition.clone();
    ps.direction1 = new Vector3(0, 1, 0);
    ps.direction2 = new Vector3(0, 1, 0);
    ps.minEmitPower = 14;
    ps.maxEmitPower = 26;
    ps.color1 = new Color4(color.r * 1.8, color.g * 1.8, color.b * 1.8, 1);
    ps.color2 = new Color4(1, 1, 1, 1);
    ps.colorDead = new Color4(color.r, color.g, color.b, 0);
    ps.minSize = 1.1;
    ps.maxSize = 2.4;
    ps.minLifeTime = 0.35;
    ps.maxLifeTime = 0.8;
    ps.emitRate = 320;
    ps.gravity = Vector3.Zero();
    ps.targetStopDuration = 0.1;
    ps.start();

    // 生命周期动画：柱体横向扩张 + 整体淡出，结束后自动清理
    const start = performance.now();
    const duration = 1.1;
    const observer = this.scene.onBeforeRenderObservable.add(() => {
      const t = Math.min(1, (performance.now() - start) / 1000 / duration);
      const s = 1 + t * 2.6;
      beam.scaling.set(s, 1, s);
      mat.alpha = 0.55 * (1 - t);
      if (t >= 1) {
        this.scene.onBeforeRenderObservable.remove(observer);
        ps.stop(); // 停止发射，让存活粒子自然消亡
        window.setTimeout(() => ps.dispose(), 1200);
        beam.dispose();
        mat.dispose();
      }
    });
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
