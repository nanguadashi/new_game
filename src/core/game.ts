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
import { WorldCollision } from '../world/collision';
import { heightAt } from '../world/terrain';
import { FUTURE_THEME, WW2_THEME } from '../assets/themes';
import { Hud } from '../ui/hud';
import { Effects } from '../fx/effects';
import { AudioManager } from '../fx/audio';
import { Weapon } from '../combat/weapon';
import { Health } from '../combat/health';
import { EnemyManager } from '../ai/enemyManager';
import { Bracelet } from '../teleport/bracelet';
import type { Vehicle } from '../vehicle/vehicle';

/**
 * 游戏主类：双战场 + 战斗系统 + 主循环。
 * 两个战场各自持有独立的敌人管理器（状态相互独立），穿越切换可见性。
 */
export class Game {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly input: InputManager;
  private readonly player: PlayerController;
  private readonly hud = new Hud();

  private readonly effects: Effects;
  private readonly weapon: Weapon;
  private readonly audio = new AudioManager();
  private readonly playerHealth = new Health(100);
  private readonly bracelet = new Bracelet();
  private readonly collision: WorldCollision;

  private readonly battlefields: Battlefield[];
  private readonly enemyManagers: EnemyManager[];
  private readonly spawn = new Vector3();
  private current = 0;

  private readonly sun: DirectionalLight;
  private readonly hemi: HemisphericLight;

  private switching = false;
  private hudTimer = 0;
  private invulnTimer = 0;

  /** 每次击杀得分 */
  private readonly killPoints = 100;

  constructor(engine: Engine, canvas: HTMLCanvasElement) {
    this.engine = engine;
    this.scene = new Scene(engine);
    this.input = new InputManager(canvas);

    // 布局在控制器之前生成：碰撞数据（两战场共用一份）随控制器注入
    const layout = generateLayout(42);
    this.collision = new WorldCollision(layout);
    this.player = new PlayerController(this.scene, this.input, this.collision);
    this.effects = new Effects(this.scene);
    this.weapon = new Weapon(this.player, this.effects);
    // 开火后坐 + 枪声 + 真实枪口位置（视模提供）
    this.weapon.onFire = () => {
      this.player.viewmodel.kick();
      this.audio.shot();
    };
    this.weapon.muzzleProvider = () => this.player.viewmodel.getMuzzleWorld();

    // 音频需要用户手势解锁：首次点击（进入游戏）或按键时创建上下文
    canvas.addEventListener('click', () => this.audio.unlock(), { once: true });
    window.addEventListener('keydown', () => this.audio.unlock(), { once: true });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        this.audio.unlock(); // 切回标签页时恢复被挂起的上下文
      }
    });

    // 灯光（切战场时改颜色/强度）
    this.hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), this.scene);
    this.sun = new DirectionalLight('sun', new Vector3(-0.4, -1, -0.3), this.scene);

    // 双战场：共享布局实例
    this.battlefields = [
      new Battlefield(this.scene, layout, WW2_THEME, this.collision),
      new Battlefield(this.scene, layout, FUTURE_THEME, this.collision),
    ];

    // 每个战场独立的敌人管理器
    this.enemyManagers = this.battlefields.map(
      (bf) =>
        new EnemyManager(this.scene, bf.theme, bf.root, {
          onFirePlayer: (origin) => {
            this.effects.spawnMuzzleFlash(origin);
            // 枪声按距离衰减（>90m 不播放）
            const dist = Vector3.Distance(origin, this.player.camera.position);
            if (dist < 90) {
              this.audio.enemyShot(Math.max(0.15, 1 - dist / 90));
            }
          },
          onDeath: () => {
            this.hud.addKill(this.killPoints);
            this.audio.kill();
          },
        }),
    );
    this.enemyManagers.forEach((m) => m.spawn(layout));

    // 玩家受击/死亡回调
    this.playerHealth.onDamaged = () => {
      this.hud.damageFlash();
      this.hud.setHealth(this.playerHealth.current, this.playerHealth.max);
      this.audio.damaged();
    };
    this.playerHealth.onDeath = () => this.respawn();

    this.applyTheme(this.battlefields[0].theme);
    this.battlefields[1].setVisible(false);

    // 出生在战略点 A
    const spawnPoint = layout.strategicPoints[0];
    this.spawn.set(spawnPoint.x + 25, 0, spawnPoint.z + 25);
    this.player.spawnAt(this.spawn.x, this.spawn.z);
    this.invulnTimer = 2; // 初始出生短暂无敌，避免被出生点附近敌人秒杀

    // T 键穿越战场（手环校验：能量 ≥ 20 且不在冷却中）
    this.input.onKeyPress('KeyT', () => this.tryTeleport());

    // E 键上下载具
    this.input.onKeyPress('KeyE', () => this.handleVehicleKey());
  }

  start(): void {
    this.scene.activeCamera = this.player.camera;
    this.hud.setBattlefieldName(this.battlefields[this.current].theme.name);
    this.hud.setHealth(this.playerHealth.current, this.playerHealth.max);

    this.engine.runRenderLoop(() => {
      const dt = this.engine.getDeltaTime() / 1000;
      this.player.update(dt);
      this.bracelet.update(dt);

      // 重生无敌计时
      if (this.invulnTimer > 0) {
        this.invulnTimer -= dt;
        this.playerHealth.invulnerable = this.invulnTimer > 0;
      }

      // 射击（左键，驾驶中禁用）：敌人碰撞盒 + 当前战场建筑/载具阻挡物统一射线检测
      if (!this.player.mounted && this.input.isMouseDown(0)) {
        const enemy = this.weapon.tryFire(
          dt,
          this.enemyManagers[this.current].getColliders(),
          this.battlefields[this.current].blockers,
        );
        if (enemy) {
          this.audio.hitMarker();
          enemy.health.damage(this.weapon.damage);
        }
      }

      // 步行时与当前战场载具碰撞（驾驶中自身就是载具，跳过）
      if (!this.player.mounted) {
        this.collision.resolveCircles(
          this.player.camera.position,
          this.player.collisionRadius,
          this.battlefields[this.current].vehicles.map((v) => ({ x: v.x, z: v.z, r: v.playerBlockRadius })),
        );
      }

      // 载具引擎声随转速变化（未驾驶时渐弱）
      this.audio.setEngineSpeed(this.player.mounted ? this.player.mountedVehicleSpeed : 0);

      // 当前战场敌人更新
      this.enemyManagers[this.current].update(dt, this.player.camera.position, this.playerHealth);

      this.updateVehiclePrompt();
      this.updateHud(dt);
      this.scene.render();
    });
  }

  /** 阵亡重生：下车 + 回满血 + 短暂无敌 */
  private respawn(): void {
    this.audio.death();
    this.player.unmount(); // 驾驶中阵亡：先离开载具
    this.audio.vehicleStop();
    window.setTimeout(() => {
      this.player.spawnAt(this.spawn.x, this.spawn.z);
      this.playerHealth.reset();
      this.playerHealth.invulnerable = true; // 立即无敌，避免下一帧空窗被命中
      this.invulnTimer = 2;
      this.hud.setHealth(this.playerHealth.current, this.playerHealth.max);
      this.hud.showToast('阵亡，已重生');
    }, 800);
  }

  /** E 键：上车（靠近载具时）/ 下车 */
  private handleVehicleKey(): void {
    if (this.player.mounted) {
      this.player.unmount();
      this.audio.exitVehicle();
      this.audio.vehicleStop();
      this.hud.showToast('已离开载具');
      return;
    }
    const vehicle = this.nearestVehicle(4.5);
    if (vehicle) {
      this.player.mount(vehicle);
      this.audio.enterVehicle();
      this.audio.vehicleStart();
      this.hud.showToast('已进入载具：W 油门 · S 刹车/倒车 · A/D 转向 · E 离开');
    }
  }

  /** 当前战场中距玩家最近的载具（仅距离 < maxDist 时返回） */
  private nearestVehicle(maxDist: number): Vehicle | null {
    const p = this.player.camera.position;
    let best: Vehicle | null = null;
    let bestD2 = maxDist * maxDist;
    for (const v of this.battlefields[this.current].vehicles) {
      const dx = v.x - p.x;
      const dz = v.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = v;
      }
    }
    return best;
  }

  /** 每帧刷新上下车提示 */
  private updateVehiclePrompt(): void {
    if (this.player.mounted) {
      this.hud.setPrompt('E 离开载具');
    } else {
      this.hud.setPrompt(this.nearestVehicle(4.5) ? 'E 进入载具' : '');
    }
  }

  /** 尝试穿越：手环校验 → 粒子光柱 → 切换战场。失败时给出提示。 */
  private tryTeleport(): void {
    if (this.switching) {
      return;
    }
    if (this.player.mounted) {
      this.hud.showToast('驾驶中无法穿越，请先下车');
      this.audio.teleportFail();
      return;
    }
    const result = this.bracelet.tryTeleport();
    if (!result.ok) {
      this.hud.showToast(
        result.reason === 'energy'
          ? '能量不足，无法穿越（需 20 能量）'
          : `穿越冷却中，剩余 ${Math.ceil(this.bracelet.cooldown)} 秒`,
      );
      this.audio.teleportFail();
      return;
    }

    this.audio.teleport();

    // 光柱从玩家脚下喷发。挂在场景根下（不随战场根切换），
    // 坐标在两战场一致，因此同一光柱横跨出发/到达两幕。
    const p = this.player.camera.position;
    const beamBase = new Vector3(p.x, heightAt(p.x, p.z), p.z);
    const accent = this.battlefields[this.current].theme.accent;
    this.effects.spawnTeleportBeam(beamBase, accent);

    this.switchBattlefield();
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
      this.player.viewmodel.setTheme(next.theme.id); // 武器视模随战场主题切换

      // 穿越后短暂无敌，避免落地瞬间被新战场敌人攻击
      this.playerHealth.invulnerable = true;
      this.invulnTimer = 2;

      this.hud.setBattlefieldName(next.theme.name);
      this.hud.showToast(`已穿越 → ${next.theme.name}（能量 ${Math.floor(this.bracelet.energy)}）`);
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

  /** HUD 坐标 + 手环状态刷新（10Hz 节流） */
  private updateHud(dt: number): void {
    this.hudTimer += dt;
    if (this.hudTimer < 0.1) {
      return;
    }
    this.hudTimer = 0;
    const p = this.player.camera.position;
    this.hud.setCoords(p.x, p.y, p.z);
    this.hud.setBracelet(this.bracelet.energy, this.bracelet.cooldown);
  }
}
