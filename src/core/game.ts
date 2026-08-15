import {
  Color4,
  DirectionalLight,
  Engine,
  HemisphericLight,
  Scene,
  Vector3,
} from '@babylonjs/core';
import { InputManager } from './input';
import { PlayerController } from '../player/playerController';
import { Battlefield } from '../world/battlefield';
import { generateLayout } from '../world/layout';
import { FUTURE_THEME, WW2_THEME } from '../assets/themes';
import { Hud } from '../ui/hud';

/**
 * 游戏主类：双战场管理 + 主循环。
 * 两个战场共用同一布局（地形/战略点/载具分布一致），仅主题不同；
 * 全部处于同一场景中，穿越 = 整体切换可见性 + 玩家坐标保持不变。
 */
export class Game {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly input: InputManager;
  private readonly player: PlayerController;
  private readonly hud = new Hud();

  private readonly battlefields: Battlefield[];
  private current = 0;

  private readonly sun: DirectionalLight;
  private readonly hemi: HemisphericLight;

  private switching = false;
  private hudTimer = 0;

  constructor(engine: Engine, canvas: HTMLCanvasElement) {
    this.engine = engine;
    this.scene = new Scene(engine);
    this.input = new InputManager(canvas);
    this.player = new PlayerController(this.scene, this.input);

    // 灯光（切战场时改颜色/强度）
    this.hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), this.scene);
    this.sun = new DirectionalLight('sun', new Vector3(-0.4, -1, -0.3), this.scene);

    // 双战场：共享布局实例
    const layout = generateLayout(42);
    this.battlefields = [
      new Battlefield(this.scene, layout, WW2_THEME),
      new Battlefield(this.scene, layout, FUTURE_THEME),
    ];

    this.applyTheme(this.battlefields[0].theme);
    this.battlefields[1].setVisible(false);

    // 出生在战略点 A
    const spawn = layout.strategicPoints[0];
    this.player.spawnAt(spawn.x + 25, spawn.z + 25);

    // T 键穿越战场（手环能量/冷却机制在穿越里程碑接入）
    this.input.onKeyPress('KeyT', () => this.switchBattlefield());
  }

  start(): void {
    this.scene.activeCamera = this.player.camera;
    this.hud.setBattlefieldName(this.battlefields[this.current].theme.name);

    this.engine.runRenderLoop(() => {
      const dt = this.engine.getDeltaTime() / 1000;
      this.player.update(dt);
      this.updateHud(dt);
      this.scene.render();
    });
  }

  /** 穿越到另一战场：闪屏过渡，坐标保持不变（两战场布局一致） */
  private switchBattlefield(): void {
    if (this.switching) {
      return;
    }
    this.switching = true;

    this.hud.flashTransition(() => {
      this.battlefields[this.current].setVisible(false);
      this.current = 1 - this.current;
      const next = this.battlefields[this.current];
      next.setVisible(true);
      this.applyTheme(next.theme);

      this.hud.setBattlefieldName(next.theme.name);
      this.hud.showToast(`已穿越 → ${next.theme.name}`);
      this.switching = false;
    });
  }

  /** 按主题应用天空/雾/光照 */
  private applyTheme(theme: (typeof this.battlefields)[number]['theme']): void {
    const c = theme.skyColor;
    this.scene.clearColor = new Color4(c.r, c.g, c.b, 1);

    this.scene.fogMode = Scene.FOGMODE_LINEAR;
    this.scene.fogColor = c;
    this.scene.fogStart = 400;
    this.scene.fogEnd = 1600;

    this.sun.diffuse = theme.sunColor;
    this.sun.intensity = theme.sunIntensity;
    this.hemi.intensity = theme.hemiIntensity;
  }

  /** HUD 坐标刷新（10Hz 节流） */
  private updateHud(dt: number): void {
    this.hudTimer += dt;
    if (this.hudTimer < 0.1) {
      return;
    }
    this.hudTimer = 0;
    const p = this.player.camera.position;
    this.hud.setCoords(p.x, p.y, p.z);
  }
}
