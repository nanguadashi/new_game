/**
 * HUD：战场名/坐标、血条、准星、击杀数、穿越闪屏、受击红闪（纯 DOM）。
 */
export class Hud {
  private readonly info: HTMLDivElement;
  private readonly toast: HTMLDivElement;
  private readonly flash: HTMLDivElement;
  private readonly crosshair: HTMLDivElement;
  private readonly healthBar: HTMLDivElement;
  private readonly healthText: HTMLDivElement;
  private readonly killCount: HTMLDivElement;
  private readonly damage: HTMLDivElement;

  private toastTimer = 0;
  private damageTimer = 0;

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

    // 准星
    this.crosshair = document.createElement('div');
    this.crosshair.style.cssText = [
      'position:fixed',
      'top:50%',
      'left:50%',
      'width:6px',
      'height:6px',
      'transform:translate(-50%,-50%)',
      'background:#fff',
      'border-radius:50%',
      'box-shadow:0 0 0 2px rgba(0,0,0,.6)',
      'pointer-events:none',
      'z-index:22',
    ].join(';');

    // 血条
    this.healthBar = document.createElement('div');
    this.healthBar.style.cssText = [
      'position:fixed',
      'bottom:28px',
      'left:24px',
      'width:240px',
      'height:16px',
      'background:rgba(0,0,0,.5)',
      'border:2px solid rgba(255,255,255,.7)',
      'border-radius:3px',
      'overflow:hidden',
      'pointer-events:none',
      'z-index:20',
    ].join(';');
    this.healthText = document.createElement('div');
    this.healthText.style.cssText = [
      'height:100%',
      'width:100%',
      'background:#d43a3a',
      'transition:width .15s ease-out',
    ].join(';');
    this.healthBar.appendChild(this.healthText);

    // 击杀数
    this.killCount = document.createElement('div');
    this.killCount.style.cssText = [
      'position:fixed',
      'top:16px',
      'right:20px',
      'color:#fff',
      'font:600 18px/1.4 system-ui,sans-serif',
      'text-shadow:0 1px 3px rgba(0,0,0,.8)',
      'pointer-events:none',
      'z-index:20',
    ].join(';');

    // 受击红闪
    this.damage = document.createElement('div');
    this.damage.style.cssText = [
      'position:fixed',
      'inset:0',
      'box-shadow:inset 0 0 120px 40px rgba(200,0,0,.55)',
      'opacity:0',
      'pointer-events:none',
      'transition:opacity .25s ease-out',
      'z-index:25',
    ].join(';');

    document.body.append(
      this.info,
      this.toast,
      this.flash,
      this.crosshair,
      this.healthBar,
      this.killCount,
      this.damage,
    );
  }

  setBattlefieldName(name: string): void {
    this.info.dataset.battlefield = name;
  }

  setCoords(x: number, y: number, z: number): void {
    this.info.textContent = `${this.info.dataset.battlefield ?? ''}\nX ${x.toFixed(0)}  Y ${y.toFixed(0)}  Z ${z.toFixed(0)}`;
    this.info.style.whiteSpace = 'pre';
  }

  setHealth(current: number, max: number): void {
    const pct = Math.max(0, Math.min(100, (current / max) * 100));
    this.healthText.style.width = `${pct}%`;
  }

  setKills(n: number): void {
    this.killCount.textContent = `击杀 ${n}`;
  }

  showToast(text: string, durationMs = 2000): void {
    this.toast.textContent = text;
    this.toast.style.opacity = '1';
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.style.opacity = '0';
    }, durationMs);
  }

  /** 受击红闪（短暂提示） */
  damageFlash(): void {
    this.damage.style.opacity = '1';
    window.clearTimeout(this.damageTimer);
    this.damageTimer = window.setTimeout(() => {
      this.damage.style.opacity = '0';
    }, 140);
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
