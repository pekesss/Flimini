export type ProjectorStyle = "carousel" | "rollei" | "hasselblad";

function jitter(base: number, pct = 0.04): number {
  return base * (1 + (Math.random() * 2 - 1) * pct);
}

export class SlideProjectorAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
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
      master.gain.value = this.muted ? 0 : 0.85;
      master.connect(ctx.destination);
      this.masterGain = master;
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
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, now, 0.02);
    }
  }

  public startFan(style: ProjectorStyle): void {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;

    const trigger = () => {
      if (!this.ctx || !this.masterGain || this.muted) return;
      const c = this.ctx;
      const now = c.currentTime + 0.04;

      // 1) Distinct mechanical power rocker switch ("KA-CLACK!")
      this.playCrispTransient(c, now, 1850, 740, 0.016, 0.34);
      this.playCrispTransient(c, now + 0.026, 1120, 420, 0.022, 0.26);

      // 2) First slide mechanical feed into the illuminated halogen gate at 780ms
      window.setTimeout(() => {
        if (this.ctx && !this.muted) {
          this.playSlideFeed(style);
        }
      }, 780);
    };

    if (ctx.state === "suspended") {
      ctx.resume().then(trigger).catch(() => {});
    } else {
      trigger();
    }
  }

  public stopFan(withClick = true): void {
    if (!this.ctx || !withClick || this.muted) return;
    const now = this.ctx.currentTime;
    this.playCrispTransient(this.ctx, now, 1120, 460, 0.014, 0.12);
  }

  public playSlideFeed(style: ProjectorStyle): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;

    if (style === "rollei") {
      // Silky, ultra-clean German micro-switch tick
      this.playCrispTransient(ctx, now + 0.01, jitter(1100), jitter(460), 0.012, 0.1);
      this.playCrispTransient(ctx, now + 0.18, jitter(880), jitter(360), 0.016, 0.09);
      return;
    }

    if (style === "hasselblad") {
      // Solid, weighty, zero-hiss medium-format metal gate click
      this.playCrispTransient(ctx, now, jitter(210), jitter(72), 0.032, 0.28);
      this.playCrispTransient(ctx, now, jitter(980), jitter(420), 0.014, 0.22);

      const lockAt = now + jitter(0.19, 0.03);
      this.playCrispTransient(ctx, lockAt, jitter(185), jitter(64), 0.038, 0.34);
      this.playCrispTransient(ctx, lockAt, jitter(1320), jitter(520), 0.016, 0.3);
      this.playCrispTransient(ctx, lockAt + 0.024, jitter(1680), jitter(780), 0.01, 0.13);
      return;
    }

    // Classic 135 Carousel: razor-clean, crisp, zero-static "tik -> CLICK!"
    this.playCrispTransient(ctx, now, jitter(260), jitter(95), 0.024, 0.22);
    this.playCrispTransient(ctx, now, jitter(1450), jitter(640), 0.011, 0.24);

    // Quick, crisp mid-cycle index tick
    this.playCrispTransient(ctx, now + jitter(0.075, 0.04), jitter(1820), jitter(880), 0.008, 0.12);

    // Crisp slide drop-in lock "CLICK!" + tiny clean settle
    const dropAt = now + jitter(0.165, 0.03);
    this.playCrispTransient(ctx, dropAt, jitter(230), jitter(84), 0.028, 0.28);
    this.playCrispTransient(ctx, dropAt, jitter(1760), jitter(720), 0.013, 0.34);
    this.playCrispTransient(ctx, dropAt + 0.022, jitter(2150), jitter(1020), 0.008, 0.14);
  }

  private playCrispTransient(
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
    osc.type = "sine";
    osc.frequency.setValueAtTime(startHz, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), at + dur);

    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(peak, at + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(at);
    osc.stop(at + dur + 0.008);
  }

  public dispose(): void {
    this.stopFan(false);
    const oldCtx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    setTimeout(() => {
      oldCtx?.close().catch(() => {});
    }, 120);
  }
}
