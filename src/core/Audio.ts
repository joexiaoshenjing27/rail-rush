import type { SaveManager } from './Save';

export class AudioManager {
  private save: SaveManager;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmWanted = false;

  constructor(save: SaveManager) {
    this.save = save;
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);
      this.applySettings();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  applySettings(): void {
    if (!this.masterGain || !this.ctx) return;
    const vol = this.muted ? 0 : this.save.data.settings.volume;
    this.masterGain.gain.setValueAtTime(vol, this.ctx.currentTime);
    if (!this.save.data.settings.music || this.muted) {
      this._clearBgmTimer();
    } else if (this.bgmWanted) {
      this.startMusic();
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.applySettings();
    return this.muted;
  }

  private _canPlaySfx(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running' && !this.muted && this.save.data.settings.sfx);
  }

  private _playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    peak = 0.22
  ): void {
    if (!this._canPlaySfx() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCoin(): void {
    this._playTone(880, 1320, 0.09, 'sine', 0.16);
  }

  playJump(): void {
    this._playTone(260, 560, 0.14, 'triangle', 0.2);
  }

  playRoll(): void {
    this._playTone(320, 140, 0.14, 'sawtooth', 0.14);
  }

  playLane(): void {
    this._playTone(420, 520, 0.05, 'sine', 0.1);
  }

  playPowerup(): void {
    this._playTone(523, 784, 0.12, 'triangle', 0.2);
    window.setTimeout(() => this._playTone(784, 1046, 0.16, 'triangle', 0.2), 75);
  }

  playHoverboard(): void {
    this._playTone(220, 680, 0.2, 'sawtooth', 0.18);
  }

  playStumble(): void {
    this._playTone(190, 90, 0.18, 'square', 0.22);
  }

  playTrainWarning(): void {
    // Dual-tone oncoming train horn
    this._playTone(311.13, 305, 0.22, 'sawtooth', 0.13);
    this._playTone(392.0, 385, 0.22, 'sawtooth', 0.11);
  }

  playCrash(): void {
    if (!this._canPlaySfx() || !this.ctx || !this.masterGain) return;
    this._playTone(140, 42, 0.28, 'sawtooth', 0.32);
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.22);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.22);
    noise.connect(g);
    g.connect(this.masterGain);
    noise.start();
  }

  playMissionComplete(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      window.setTimeout(() => this._playTone(n, n, 0.16, 'triangle', 0.2), idx * 90);
    });
  }

  startMusic(): void {
    this.bgmWanted = true;
    if (this.bgmTimer !== null) return;
    if (!this.ctx || !this.save.data.settings.music || this.muted) return;

    const bassLine = [130.81, 130.81, 164.81, 196.0, 146.83, 146.83, 174.61, 196.0];
    const leadLine = [523.25, 0, 659.25, 587.33, 523.25, 0, 392.0, 440.0];

    this.bgmTimer = window.setInterval(() => {
      if (!this.ctx || !this.masterGain || this.ctx.state !== 'running' || this.muted || !this.save.data.settings.music) {
        return;
      }
      const step = this.bgmStep++ % bassLine.length;
      const now = this.ctx.currentTime;

      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bOsc.type = 'triangle';
      bOsc.frequency.setValueAtTime(bassLine[step], now);
      bGain.gain.setValueAtTime(0.07, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      bOsc.connect(bGain);
      bGain.connect(this.masterGain);
      bOsc.start(now);
      bOsc.stop(now + 0.2);

      const leadFreq = leadLine[step];
      if (leadFreq > 0) {
        const lOsc = this.ctx.createOscillator();
        const lGain = this.ctx.createGain();
        lOsc.type = 'square';
        lOsc.frequency.setValueAtTime(leadFreq, now);
        lGain.gain.setValueAtTime(0.035, now);
        lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        lOsc.connect(lGain);
        lGain.connect(this.masterGain);
        lOsc.start(now);
        lOsc.stop(now + 0.15);
      }
    }, 220);
  }

  stopMusic(): void {
    this.bgmWanted = false;
    this._clearBgmTimer();
  }

  private _clearBgmTimer(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}
