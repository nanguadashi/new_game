/**
 * 输入管理器：键盘状态、鼠标位移、指针锁定。
 */
export class InputManager {
  private readonly keys = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  private locked = false;
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    document.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handleLockChange);
    canvas.addEventListener('click', this.handleCanvasClick);
  }

  /** 某键当前是否按下（传入 e.code，如 'KeyW'） */
  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** 读取并清空本帧累计的鼠标位移（像素） */
  consumeMouseDelta(): { dx: number; dy: number } {
    const dx = this.mouseDX;
    const dy = this.mouseDY;
    this.mouseDX = 0;
    this.mouseDY = 0;
    return { dx, dy };
  }

  requestPointerLock(): void {
    this.canvas.requestPointerLock();
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
    // 阻止空格滚动页面
    if (e.code === 'Space') {
      e.preventDefault();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.locked) {
      return;
    }
    this.mouseDX += e.movementX;
    this.mouseDY += e.movementY;
  };

  private handleLockChange = (): void => {
    this.locked = document.pointerLockElement === this.canvas;
    if (!this.locked) {
      // 退出锁定时清空输入，避免恢复后突然转向/移动
      this.mouseDX = 0;
      this.mouseDY = 0;
      this.keys.clear();
    }
  };

  private handleCanvasClick = (): void => {
    if (!this.locked) {
      this.requestPointerLock();
    }
  };
}
