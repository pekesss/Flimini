function jitter(base: number, pct = 0.05): number {
  return base * (1 + (Math.random() * 2 - 1) * pct);
}

export class LightTableAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.9;
      master.connect(ctx.destination);
      this.masterGain = master;

      const sampleCount = Math.floor(ctx.sampleRate * 0.5);
      const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.9, now, 0.02);
    }
  }

  /**
   * 精密滚轮微刀片沿片缝划断胶片的真实声学合成：
   * 1) 起滑金属微触 -> 2) 高频扫频钢刃划穿片基"唰-嘶" -> 3) 双刃错开金属细微泛音 -> 4) 切断收尾清脆限位"咔"
   */
  public playGuillotineCut(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;

    // 1) 起刀瞬间微弱金属咬合点
    this.playTransient(ctx, now, jitter(3600, 0.04), jitter(1950, 0.04), 0.011, 0.14);

    // 2) 核心：锋利钢刃快速划穿醋酸纤维胶片的扫频剪切声（完全去除闷重低频）
    this.playSweptShearNoise(
      ctx,
      now + 0.006,
      jitter(0.115, 0.05),
      jitter(2900, 0.05),
      jitter(7600, 0.05),
      jitter(4800, 0.05),
      3.1,
      0.42
    );

    // 3) 伴随划切的极高频金属刃口空气脆感（8kHz~11kHz 细丝摩擦）
    this.playSweptShearNoise(
      ctx,
      now + 0.012,
      jitter(0.095, 0.05),
      jitter(6800, 0.05),
      jitter(10800, 0.04),
      jitter(7400, 0.05),
      2.2,
      0.24
    );

    // 4) 刀锋离开底片边缘瞬间的清脆"咔/啪"断开收尾
    const snapAt = now + jitter(0.105, 0.03);
    this.playTransient(ctx, snapAt, jitter(4200, 0.04), jitter(1680, 0.04), 0.014, 0.24);
    this.playTransient(ctx, snapAt + 0.008, jitter(2450, 0.04), jitter(960, 0.04), 0.016, 0.15);
  }

  /**
   * 长胶卷缓缓滑上观片台的细腻片基摩擦声（匹配 520ms 推片动效）
   */
  public playFilmAdvance(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    this.playSweptShearNoise(
      ctx,
      now,
      0.28,
      jitter(1800, 0.06),
      jitter(3100, 0.06),
      jitter(1500, 0.06),
      2.6,
      0.085
    );
  }

  public playTrayDrop(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    this.playTransient(ctx, now, jitter(1120, 0.05), jitter(420, 0.05), 0.014, 0.13);
    this.playTransient(ctx, now + 0.016, jitter(620, 0.05), jitter(260, 0.05), 0.012, 0.07);
  }

  public playPowerSwitch(on: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;

    if (on) {
      this.playTransient(ctx, now, 1920, 760, 0.016, 0.34);
      this.playTransient(ctx, now + 0.022, 1280, 440, 0.024, 0.26);
      this.playTransient(ctx, now + 0.028, 320, 110, 0.034, 0.2);
    } else {
      this.playTransient(ctx, now, 1380, 520, 0.016, 0.28);
      this.playTransient(ctx, now + 0.02, 740, 260, 0.022, 0.22);
    }
  }

  public playDimmerStep(level: 1 | 2 | 3): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const baseHz = level === 1 ? 1050 : level === 2 ? 1420 : 1820;
    this.playTransient(ctx, now, jitter(baseHz, 0.03), jitter(baseHz * 0.44, 0.03), 0.014, 0.2);
    this.playTransient(
      ctx,
      now + 0.014,
      jitter(baseHz * 1.25, 0.03),
      jitter(baseHz * 0.65, 0.03),
      0.009,
      0.1
    );
  }

  private playTransient(
    ctx: AudioContext,
    at: number,
    startHz: number,
    endHz: number,
    dur: number,
    peak: number
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(startHz, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), at + dur);

    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(peak, at + 0.0012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(at);
    osc.stop(at + dur + 0.008);
  }

  private playSweptShearNoise(
    ctx: AudioContext,
    at: number,
    dur: number,
    startHz: number,
    midHz: number,
    endHz: number,
    q: number,
    peak: number
  ): void {
    if (!this.masterGain || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(1400, at);

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.setValueAtTime(q, at);
    bp.frequency.setValueAtTime(startHz, at);
    bp.frequency.exponentialRampToValueAtTime(midHz, at + dur * 0.58);
    bp.frequency.exponentialRampToValueAtTime(endHz, at + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(peak, at + Math.min(0.012, dur * 0.15));
    gain.gain.setValueAtTime(peak * 0.88, at + dur * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    src.connect(hp);
    hp.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    src.start(at);
    src.stop(at + dur + 0.015);
  }

  public dispose(): void {
    const oldCtx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    setTimeout(() => {
      oldCtx?.close().catch(() => {});
    }, 120);
  }
}
