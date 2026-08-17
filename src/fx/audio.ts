/**
 * 程序化音效（WebAudio 合成，零外部资产）。
 * 浏览器要求用户手势后才能启动音频：由 Game 在首次点击/按键时调用 unlock()。
 * 所有合成器（噪声爆发 + 振荡器扫频）按需创建、播完即弃；载具引擎为常驻循环节点。
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // 载具引擎循环节点
  private engineOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  /** 创建/恢复音频上下文（幂等，可绑到任意用户手势） */
  unlock(): void {
    if (!this.ctx) {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        return; // 环境不支持 WebAudio，静默降级
      }
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  /** 玩家射击 */
  shot(): void {
    this.noiseBurst(0.14, 'lowpass', 2200, 0.5, 300);
    this.tone('square', 170, 60, 0.1, 0.25);
  }

  /** 敌人射击（volume 0~1，按距离衰减） */
  enemyShot(volume = 1): void {
    this.noiseBurst(0.12, 'lowpass', 1400, 0.24 * volume, 250);
    this.tone('square', 140, 55, 0.09, 0.12 * volume);
  }

  /** 命中敌人提示 */
  hitMarker(): void {
    this.tone('sine', 1250, 1250, 0.06, 0.22);
  }

  /** 玩家受击 */
  damaged(): void {
    this.tone('sine', 110, 70, 0.18, 0.4);
    this.noiseBurst(0.1, 'lowpass', 700, 0.16);
  }

  /** 玩家阵亡 */
  death(): void {
    this.tone('sawtooth', 300, 60, 0.5, 0.25);
    this.noiseBurst(0.3, 'lowpass', 900, 0.2, 200);
  }

  /** 击杀确认 */
  kill(): void {
    this.tone('sine', 700, 1000, 0.09, 0.25);
  }

  /** 穿越成功（上升扫频 + 噪声光晕） */
  teleport(): void {
    this.tone('sine', 180, 1100, 0.7, 0.2);
    this.noiseBurst(0.7, 'bandpass', 600, 0.12, 2400);
  }

  /** 穿越失败（能量不足/冷却中） */
  teleportFail(): void {
    this.tone('square', 120, 90, 0.22, 0.15);
  }

  /** 上下车提示 */
  enterVehicle(): void {
    this.tone('square', 240, 160, 0.08, 0.2);
  }

  exitVehicle(): void {
    this.tone('square', 160, 240, 0.08, 0.2);
  }

  /** 启动载具引擎（常驻循环） */
  vehicleStart(): void {
    if (!this.ctx || !this.master || this.engineOsc) {
      return;
    }
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 300;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    this.engineGain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 0.15);
  }

  /** 引擎转速（ratio 0~1）：音高/滤波/音量联动，未驾驶传 0 会渐弱 */
  setEngineSpeed(ratio: number): void {
    if (!this.ctx || !this.engineOsc || !this.engineFilter || !this.engineGain) {
      return;
    }
    const t = this.ctx.currentTime;
    const r = Math.max(0, Math.min(1, ratio));
    this.engineOsc.frequency.setTargetAtTime(45 + r * 75, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(220 + r * 500, t, 0.1);
    this.engineGain.gain.setTargetAtTime(0.03 + r * 0.06, t, 0.1);
  }

  /** 关闭载具引擎 */
  vehicleStop(): void {
    if (!this.ctx || !this.engineOsc || !this.engineGain) {
      return;
    }
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.05);
    const osc = this.engineOsc;
    window.setTimeout(() => {
      try {
        osc.stop();
      } catch {
        // 已停止
      }
    }, 300);
    this.engineOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
  }

  /** 白噪声爆发：带通/低通滤波 + 指数衰减包络 */
  private noiseBurst(
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    gain: number,
    freqEnd?: number,
  ): void {
    if (!this.ctx || !this.master || !this.noiseBuffer || gain <= 0) {
      return;
    }
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, ctx.currentTime);
    if (freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), ctx.currentTime + duration);
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

    src.connect(filter).connect(g).connect(this.master);
    src.start();
    src.stop(ctx.currentTime + duration);
  }

  /** 振荡器扫频：包络淡出 */
  private tone(
    type: OscillatorType,
    f0: number,
    f1: number,
    duration: number,
    gain: number,
  ): void {
    if (!this.ctx || !this.master || gain <= 0) {
      return;
    }
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, f0), ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), ctx.currentTime + duration);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

    osc.connect(g).connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  private createNoiseBuffer(): AudioBuffer {
    const ctx = this.ctx as AudioContext;
    const length = Math.floor(ctx.sampleRate * 1); // 1 秒循环白噪声
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }
}
