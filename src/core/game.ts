import {
  Color3,
  Color4,
  Engine,
  HemisphericLight,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core';
import { InputManager } from './input';
import { PlayerController } from '../player/playerController';

/**
 * 游戏主类：持有引擎与场景，驱动主循环。
 */
export class Game {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly input: InputManager;
  private readonly player: PlayerController;

  constructor(engine: Engine, canvas: HTMLCanvasElement) {
    this.engine = engine;
    this.scene = new Scene(engine);
    this.input = new InputManager(canvas);
    this.player = new PlayerController(this.scene, this.input);
  }

  start(): void {
    this.scene.activeCamera = this.player.camera;
    this.buildEnvironment();

    this.engine.runRenderLoop(() => {
      const dt = this.engine.getDeltaTime() / 1000;
      this.player.update(dt);
      this.scene.render();
    });
  }

  /** 临时测试环境：天空 + 灯光 + 平坦地面（后续替换为程序化战场） */
  private buildEnvironment(): void {
    this.scene.clearColor = new Color4(0.45, 0.62, 0.85, 1);

    const light = new HemisphericLight('sun', new Vector3(0, 1, 0), this.scene);
    light.intensity = 0.85;

    const ground = MeshBuilder.CreateGround('ground', { width: 400, height: 400 }, this.scene);
    const groundMat = new StandardMaterial('groundMat', this.scene);
    groundMat.diffuseColor = new Color3(0.35, 0.45, 0.3);
    ground.material = groundMat;
  }
}
