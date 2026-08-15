/**
 * 输入管理器：键盘状态、鼠标位移、指针锁定、单次按键回调。
 */
export class InputManager {
  private readonly keys = new Set<string>();
  private readonly pressHandlers = new Map<string, Set<() => void>>();
  private readonly mouseButtons = new Set<number>();
  private mouseDX = 0;
  private mouseDY = 0;
  private locked = false;
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    document.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('mousedown', this.handleMouseDown);
    document.addEventListener('mouseup', this.handleMouseUp);
    document.addEventListener('pointerlockchange', this.handleLockChange);
    canvas.addEventListener('click', this.handleCanvasClick);
  }

  /** 某键当前是否按下（传入 e.code，如 'KeyW'） */
  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** 某鼠标键当前是否按下（0=左键, 2=右键） */
  isMouseDown(button: number): boolean {
    return this.mouseButtons.has(button);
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

  /** 注册单次按下回调（不重复触发，长按只算一次） */
  onKeyPress(code: string, handler: () => void): void {
    let set = this.pressHandlers.get(code);
    if (!set) {
      set = new Set();
      this.pressHandlers.set(code, set);
    }
    set.add(handler);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
    // 阻止空格滚动页面
    if (e.code === 'Space') {
      e.preventDefault();
    }
    if (!e.repeat) {
      this.pressHandlers.get(e.code)?.forEach((handler) => handler());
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

  private handleMouseDown = (e: MouseEvent): void => {
    this.mouseButtons.add(e.button);
  };

  private handleMouseUp = (e: MouseEvent): void => {
    this.mouseButtons.delete(e.button);
  };

  private handleLockChange = (): void => {
    this.locked = document.pointerLockElement === this.canvas;
    if (!this.locked) {
      // 退出锁定时清空输入，避免恢复后突然转向/移动
      this.mouseDX = 0;
      this.mouseDY = 0;
      this.keys.clear();
      this.mouseButtons.clear();
    }
  };

  private handleCanvasClick = (): void => {
    if (!this.locked) {
      this.requestPointerLock();
    }
  };
}
