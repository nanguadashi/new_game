/**
 * HUD：战场名/坐标、血条、准星、击杀/得分、手环能量+冷却、
 * 穿越闪屏、受击红闪、击杀弹字、交互提示（纯 DOM）。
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
  private readonly braceletBar: HTMLDivElement;
  private readonly braceletFill: HTMLDivElement;
  private readonly braceletValue: HTMLSpanElement;
  private readonly cooldownText: HTMLSpanElement;
  private readonly killPopup: HTMLDivElement;
  private readonly prompt: HTMLDivElement;

  private toastTimer = 0;
  private damageTimer = 0;
  private lastBraceletKey = '';
  private kills = 0;
  private score = 0;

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
    this.killCount.textContent = '击杀 0 · 得分 0';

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

    // 手环能量条 + 冷却（血条上方）
    this.braceletBar = document.createElement('div');
    this.braceletBar.style.cssText = [
      'position:fixed',
      'bottom:58px',
      'left:24px',
      'display:flex',
      'align-items:center',
      'gap:8px',
      'color:#fff',
      'font:12px/1.4 Consolas,monospace',
      'text-shadow:0 1px 3px rgba(0,0,0,.8)',
      'pointer-events:none',
      'z-index:20',
    ].join(';');
    this.braceletValue = document.createElement('span');
    this.braceletValue.textContent = '手环能量 100';
    const barWrap = document.createElement('div');
    barWrap.style.cssText = [
      'width:160px',
      'height:10px',
      'background:rgba(0,0,0,.5)',
      'border:1px solid rgba(255,255,255,.5)',
      'border-radius:2px',
      'overflow:hidden',
    ].join(';');
    this.braceletFill = document.createElement('div');
    this.braceletFill.style.cssText = [
      'height:100%',
      'width:100%',
      'background:linear-gradient(90deg,#2bb6c9,#63e6f0)',
      'transition:width .2s linear',
    ].join(';');
    barWrap.appendChild(this.braceletFill);
    this.cooldownText = document.createElement('span');
    this.cooldownText.style.minWidth = '86px';
    this.braceletBar.append(this.braceletValue, barWrap, this.cooldownText);

    // 击杀弹字（准星下方短暂上浮）
    this.killPopup = document.createElement('div');
    this.killPopup.style.cssText = [
      'position:fixed',
      'top:41%',
      'left:50%',
      'transform:translate(-50%,0)',
      'color:#ffd76a',
      'font:700 26px/1 system-ui,sans-serif',
      'text-shadow:0 2px 6px rgba(0,0,0,.9)',
      'pointer-events:none',
      'opacity:0',
      'z-index:22',
    ].join(';');

    // 交互提示（上下车等）
    this.prompt = document.createElement('div');
    this.prompt.style.cssText = [
      'position:fixed',
      'bottom:16%',
      'left:50%',
      'transform:translateX(-50%)',
      'color:#ffd76a',
      'font:600 18px/1.4 system-ui,sans-serif',
      'text-shadow:0 2px 6px rgba(0,0,0,.9)',
      'pointer-events:none',
      'opacity:0',
      'transition:opacity .15s',
      'z-index:20',
    ].join(';');

    document.body.append(
      this.info,
      this.toast,
      this.flash,
      this.crosshair,
      this.healthBar,
      this.killCount,
      this.damage,
      this.braceletBar,
      this.killPopup,
      this.prompt,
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

  /** 记录一次击杀（内部累计，供击杀/得分显示） */
  addKill(points: number): void {
    this.kills += 1;
    this.score += points;
    this.killCount.textContent = `击杀 ${this.kills} · 得分 ${this.score}`;
    this.showKillPopup(points);
  }

  /** 击杀弹字：+得分 短暂上浮淡出 */
  private showKillPopup(points: number): void {
    this.killPopup.textContent = `+${points}`;
    this.killPopup.style.transition = 'none';
    this.killPopup.style.opacity = '1';
    this.killPopup.style.transform = 'translate(-50%,0)';
    // 下一帧开启过渡，触发上浮动画
    requestAnimationFrame(() => {
      this.killPopup.style.transition = 'opacity .55s ease-out, transform .75s ease-out';
      this.killPopup.style.opacity = '0';
      this.killPopup.style.transform = 'translate(-50%,-58px)';
    });
  }

  /** 手环状态：能量条 + 冷却倒计时 / 就绪提示 */
  setBracelet(energy: number, cooldown: number): void {
    const pct = Math.max(0, Math.min(100, energy));
    const cd = Math.ceil(cooldown);
    const key = `${Math.floor(pct)}|${cd}`;
    if (key === this.lastBraceletKey) {
      return; // 无变化跳过 DOM 写入（每秒最多刷新几次）
    }
    this.lastBraceletKey = key;

    this.braceletFill.style.width = `${pct}%`;
    this.braceletValue.textContent = `手环能量 ${Math.floor(energy)}`;

    if (cooldown > 0) {
      this.cooldownText.textContent = `冷却 ${cd}s`;
      this.cooldownText.style.color = '#ffb14d';
    } else if (energy >= 20) {
      this.cooldownText.textContent = '就绪';
      this.cooldownText.style.color = '#6fe08a';
    } else {
      this.cooldownText.textContent = '能量不足';
      this.cooldownText.style.color = '#ff6b6b';
    }
  }

  /** 交互提示（空字符串隐藏，例如「按 E 进入载具」） */
  setPrompt(text: string): void {
    if (this.prompt.textContent === text) {
      return;
    }
    this.prompt.textContent = text;
    this.prompt.style.opacity = text ? '1' : '0';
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
