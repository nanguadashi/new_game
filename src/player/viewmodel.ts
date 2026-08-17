import {
  Axis,
  Color3,
  FreeCamera,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { FUTURE_THEME } from '../assets/themes';

/**
 * 第一人称视模：主题化枪械 + 双手 + 腿部（纯程序化低多边形）。
 * 挂在相机下随视角移动；动画：行走摆动、呼吸待机、开火后坐。
 * 枪械按战场主题切换（二战栓动步枪 / 未来能量步枪），穿越时由 Game 调用 setTheme。
 */
export type ViewModelTheme = 'ww2' | 'future';

export interface ViewModelMotion {
  /** 是否在水平移动 */
  moving: boolean;
  /** 是否贴地 */
  grounded: boolean;
  /** 速度比例 0~1（用于摆动频率/幅度） */
  speedRatio: number;
}

const GUN_BASE = new Vector3(0.24, -0.24, -0.5); // 枪械组在相机空间的原点（右/下/前）

export class ViewModel {
  private readonly camera: FreeCamera;
  private readonly gunRoot: TransformNode;
  private readonly guns = new Map<ViewModelTheme, TransformNode>();
  private readonly legL: TransformNode;
  private readonly legR: TransformNode;

  private time = 0;
  private bobPhase = 0;
  private legPhase = 0;
  private legSwing = 0;
  private recoil = 0;
  private currentTheme: ViewModelTheme = 'ww2';

  constructor(scene: Scene, camera: FreeCamera) {
    this.camera = camera;

    this.gunRoot = new TransformNode('viewmodel_gun', scene);
    this.gunRoot.parent = camera;
    this.gunRoot.position.copyFrom(GUN_BASE);

    this.guns.set('ww2', this.buildWw2Rifle(scene));
    this.guns.set('future', this.buildFutureRifle(scene));
    this.setTheme('ww2');

    // 腿部：髋枢轴在相机下方（眼高 1.7m → 髋约 0.75m 下方）
    this.legL = this.buildLeg(scene, -0.12);
    this.legR = this.buildLeg(scene, 0.12);
  }

  /** 按战场主题切换枪模（穿越时调用） */
  setTheme(theme: ViewModelTheme): void {
    this.currentTheme = theme;
    for (const [id, node] of this.guns) {
      node.setEnabled(id === theme);
    }
  }

  setVisible(visible: boolean): void {
    this.gunRoot.setEnabled(visible);
    this.legL.setEnabled(visible);
    this.legR.setEnabled(visible);
  }

  /** 开火后坐（由 Weapon.onFire 触发） */
  kick(): void {
    this.recoil = 1;
  }

  /** 枪口世界坐标（供枪口闪光等特效） */
  getMuzzleWorld(): Vector3 {
    const abs = this.gunRoot.getAbsolutePosition();
    const forward = this.camera.getDirection(Axis.Z);
    return abs.add(forward.scale(0.72));
  }

  update(dt: number, motion: ViewModelMotion): void {
    this.time += dt;
    const active = motion.moving && motion.grounded;

    if (active) {
      const rate = Math.max(0.4, motion.speedRatio);
      this.bobPhase += dt * 6.5 * rate;
      this.legPhase += dt * 8.5 * rate;
    }
    this.recoil *= Math.exp(-9 * dt);

    // 枪身：行走摆动 + 呼吸待机 + 后坐
    const bobY = Math.sin(this.bobPhase * 2) * 0.006;
    const bobX = Math.sin(this.bobPhase) * 0.004;
    const idle = Math.sin(this.time * 1.4) * 0.003;
    this.gunRoot.position.set(
      GUN_BASE.x + bobX,
      GUN_BASE.y + bobY + idle - this.recoil * 0.02,
      GUN_BASE.z + this.recoil * 0.085,
    );
    this.gunRoot.rotation.x = -this.recoil * 0.22; // 枪口上抬
    this.gunRoot.rotation.z = Math.sin(this.bobPhase) * 0.02 * (motion.moving ? 1 : 0);

    // 腿部摆动（空中回中）
    const target = active ? 0.55 : 0;
    this.legSwing += (target - this.legSwing) * Math.min(1, dt * 10);
    this.legL.rotation.x = Math.sin(this.legPhase) * this.legSwing;
    this.legR.rotation.x = -Math.sin(this.legPhase) * this.legSwing;
  }

  /** 腿部：髋枢轴 + 裤腿 + 鞋 */
  private buildLeg(scene: Scene, x: number): TransformNode {
    const pivot = new TransformNode(`viewmodel_leg_${x}`, scene);
    pivot.parent = this.camera;
    pivot.position.set(x, -0.75, 0);

    const pants = MeshBuilder.CreateBox('leg_pants', { width: 0.15, height: 0.85, depth: 0.17 }, scene);
    pants.material = this.mat(scene, 'legPantsMat', new Color3(0.16, 0.2, 0.24));
    pants.position.y = -0.42;
    pants.parent = pivot;

    const shoe = MeshBuilder.CreateBox('leg_shoe', { width: 0.16, height: 0.12, depth: 0.28 }, scene);
    shoe.material = this.mat(scene, 'legShoeMat', new Color3(0.07, 0.08, 0.09));
    shoe.position.set(0, -0.86, 0.05);
    shoe.parent = pivot;

    return pivot;
  }

  /** 二战栓动步枪：木托 + 钢制机匣/枪管 */
  private buildWw2Rifle(scene: Scene): TransformNode {
    const root = new TransformNode('viewmodel_ww2', scene);
    root.parent = this.gunRoot;

    const wood = this.mat(scene, 'gunWoodMat', new Color3(0.42, 0.28, 0.15));
    const steel = this.mat(scene, 'gunSteelMat', new Color3(0.22, 0.24, 0.26));
    const glove = this.mat(scene, 'handMat', new Color3(0.28, 0.3, 0.3));

    const stock = MeshBuilder.CreateBox('ww2_stock', { width: 0.09, height: 0.15, depth: 0.42 }, scene);
    stock.material = wood;
    stock.position.set(0, -0.03, 0.02);
    stock.parent = root;

    const receiver = MeshBuilder.CreateBox('ww2_receiver', { width: 0.06, height: 0.09, depth: 0.2 }, scene);
    receiver.material = steel;
    receiver.position.set(0, 0.02, 0.14);
    receiver.parent = root;

    const barrel = MeshBuilder.CreateCylinder('ww2_barrel', { diameter: 0.035, height: 0.5, tessellation: 8 }, scene);
    barrel.material = steel;
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, 0.44);
    barrel.parent = root;

    const bolt = MeshBuilder.CreateBox('ww2_bolt', { width: 0.04, height: 0.04, depth: 0.08 }, scene);
    bolt.material = steel;
    bolt.position.set(0.03, 0.03, 0.1);
    bolt.parent = root;

    const sight = MeshBuilder.CreateBox('ww2_sight', { width: 0.015, height: 0.05, depth: 0.015 }, scene);
    sight.material = steel;
    sight.position.set(0, 0.09, 0.62);
    sight.parent = root;

    // 双手：右手握把（枪托前部）、左手护木
    const handR = MeshBuilder.CreateBox('ww2_hand_r', { width: 0.07, height: 0.11, depth: 0.13 }, scene);
    handR.material = glove;
    handR.position.set(0, -0.14, 0.0);
    handR.parent = root;

    const handL = MeshBuilder.CreateBox('ww2_hand_l', { width: 0.07, height: 0.1, depth: 0.12 }, scene);
    handL.material = glove;
    handL.position.set(0, -0.08, 0.32);
    handL.parent = root;

    return root;
  }

  /** 未来能量步枪：深色枪身 + 发光条 */
  private buildFutureRifle(scene: Scene): TransformNode {
    const root = new TransformNode('viewmodel_future', scene);
    root.parent = this.gunRoot;

    const dark = this.mat(scene, 'gunDarkMat', new Color3(0.18, 0.22, 0.28));
    const accent = this.glowMat(scene, FUTURE_THEME.accent);
    const glove = this.mat(scene, 'handMat_f', new Color3(0.28, 0.3, 0.3));

    const body = MeshBuilder.CreateBox('future_body', { width: 0.09, height: 0.16, depth: 0.55 }, scene);
    body.material = dark;
    body.position.set(0, 0, 0.12);
    body.parent = root;

    const shroud = MeshBuilder.CreateBox('future_shroud', { width: 0.05, height: 0.05, depth: 0.3 }, scene);
    shroud.material = dark;
    shroud.position.set(0, 0.02, 0.5);
    shroud.parent = root;

    const topGlow = MeshBuilder.CreateBox('future_glow_top', { width: 0.1, height: 0.02, depth: 0.36 }, scene);
    topGlow.material = accent;
    topGlow.position.set(0, 0.02, 0.14);
    topGlow.parent = root;

    for (const sx of [-0.055, 0.055]) {
      const sideGlow = MeshBuilder.CreateBox('future_glow_side', { width: 0.02, height: 0.05, depth: 0.4 }, scene);
      sideGlow.material = accent;
      sideGlow.position.set(sx, 0, 0.18);
      sideGlow.parent = root;
    }

    const emitter = MeshBuilder.CreateBox('future_emitter', { width: 0.04, height: 0.04, depth: 0.06 }, scene);
    emitter.material = accent;
    emitter.position.set(0, 0.02, 0.68);
    emitter.parent = root;

    // 双手
    const handR = MeshBuilder.CreateBox('future_hand_r', { width: 0.07, height: 0.11, depth: 0.13 }, scene);
    handR.material = glove;
    handR.position.set(0, -0.14, -0.02);
    handR.parent = root;

    const handL = MeshBuilder.CreateBox('future_hand_l', { width: 0.07, height: 0.1, depth: 0.12 }, scene);
    handL.material = glove;
    handL.position.set(0, -0.09, 0.34);
    handL.parent = root;

    return root;
  }

  private mat(scene: Scene, name: string, color: Color3): StandardMaterial {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = color;
    m.specularColor = Color3.Black();
    return m;
  }

  private glowMat(scene: Scene, color: Color3): StandardMaterial {
    const m = this.mat(scene, `glow_${color.toHexString()}`, color);
    m.emissiveColor = color.scale(1.1);
    return m;
  }

  /** 供调试/测试：当前主题 */
  get theme(): ViewModelTheme {
    return this.currentTheme;
  }
}
