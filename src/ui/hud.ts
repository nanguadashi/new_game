/**
 * HUD：战场名、坐标显示与穿越闪屏效果（纯 DOM，后续扩展血条/能量/冷却）。
 */
export class Hud {
  private readonly info: HTMLDivElement;
  private readonly toast: HTMLDivElement;
  private readonly flash: HTMLDivElement;
  private toastTimer = 0;

  constructor() {
    this.info = document.createElement('div');
    this.info.style.cssText = [
      'position:fixed',
      'top:16px',
      'left:16px',
      'color:#fff',
      'font:14px/1.7 Consolas,monospace',
      'text-shadow:0 1px 3px rgba(0,0,0,.8)',
      'pointer-events:none',
      'z-index:20',
    ].join(';');

    this.toast = document.createElement('div');
    this.toast.style.cssText = [
      'position:fixed',
      'top:20%',
      'left:50%',
      'transform:translateX(-50%)',
      'color:#fff',
      'font:600 22px/1.4 system-ui,sans-serif',
      'text-shadow:0 2px 8px rgba(0,0,0,.9)',
      'pointer-events:none',
      'opacity:0',
      'transition:opacity .3s',
      'z-index:21',
    ].join(';');

    this.flash = document.createElement('div');
    this.flash.style.cssText = [
      'position:fixed',
      'inset:0',
      'background:#fff',
      'opacity:0',
      'pointer-events:none',
      'transition:opacity .18s ease-out',
      'z-index:30',
    ].join(';');

    document.body.append(this.info, this.toast, this.flash);
  }

  setBattlefieldName(name: string): void {
    this.info.dataset.battlefield = name;
  }

  setCoords(x: number, y: number, z: number): void {
    this.info.textContent = `${this.info.dataset.battlefield ?? ''}\nX ${x.toFixed(0)}  Y ${y.toFixed(0)}  Z ${z.toFixed(0)}`;
    this.info.style.whiteSpace = 'pre';
  }

  showToast(text: string, durationMs = 2000): void {
    this.toast.textContent = text;
    this.toast.style.opacity = '1';
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.style.opacity = '0';
    }, durationMs);
  }

  /** 穿越闪屏：亮起后回调（真正切换战场），再淡出 */
  flashTransition(onMidpoint: () => void): void {
    this.flash.style.opacity = '0.95';
    window.setTimeout(() => {
      onMidpoint();
      this.flash.style.opacity = '0';
    }, 200);
  }
}
