import { normalizeAnimalId } from '../../shared/constants';
import type { AnimalId, FighterSnapshot, GameEvent, MapId, WeaponType } from '../../shared/types';

export type BgmTheme = 'christmas' | 'pirate' | 'space' | 'boss' | 'party';

interface BgmPatternSpec {
  bpm: number;
  melody: number[];
  bass: number[];
  lead: 'marimba' | 'synth' | 'brass';
  sleigh: boolean;
  celesta: boolean;
}

const BGM_PATTERNS: Record<BgmTheme, BgmPatternSpec> = {
  christmas: {
    bpm: 128,
    melody: [
      523.25, 0, 659.25, 783.99, 0, 659.25, 880.0, 783.99,
      698.46, 0, 880.0, 1046.5, 0, 880.0, 783.99, 659.25,
      587.33, 0, 698.46, 880.0, 0, 783.99, 659.25, 587.33,
      523.25, 659.25, 783.99, 0, 1046.5, 0, 783.99, 0,
    ],
    bass: [
      130.81, 0, 196.0, 0, 130.81, 0, 196.0, 0,
      174.61, 0, 220.0, 0, 174.61, 0, 196.0, 0,
      146.83, 0, 196.0, 0, 196.0, 0, 146.83, 0,
      130.81, 0, 196.0, 0, 130.81, 164.81, 196.0, 0,
    ],
    lead: 'marimba',
    sleigh: true,
    celesta: true,
  },
  pirate: {
    bpm: 134,
    melody: [
      293.66, 349.23, 440.0, 0, 523.25, 440.0, 392.0, 349.23,
      329.63, 392.0, 493.88, 0, 440.0, 392.0, 349.23, 329.63,
      293.66, 349.23, 440.0, 523.25, 587.33, 0, 523.25, 440.0,
      392.0, 440.0, 523.25, 392.0, 349.23, 329.63, 293.66, 0,
    ],
    bass: [
      146.83, 0, 220.0, 0, 146.83, 0, 220.0, 0,
      130.81, 0, 196.0, 0, 130.81, 0, 196.0, 0,
      146.83, 0, 220.0, 0, 174.61, 0, 220.0, 0,
      196.0, 0, 130.81, 0, 146.83, 0, 146.83, 0,
    ],
    lead: 'marimba',
    sleigh: false,
    celesta: false,
  },
  space: {
    bpm: 124,
    melody: [
      440.0, 523.25, 659.25, 783.99, 880.0, 783.99, 659.25, 523.25,
      349.23, 440.0, 523.25, 659.25, 698.46, 659.25, 523.25, 440.0,
      392.0, 493.88, 587.33, 783.99, 659.25, 587.33, 493.88, 392.0,
      440.0, 659.25, 880.0, 0, 783.99, 659.25, 523.25, 0,
    ],
    bass: [
      110.0, 0, 110.0, 0, 164.81, 0, 110.0, 0,
      87.31, 0, 87.31, 0, 130.81, 0, 174.61, 0,
      98.0, 0, 98.0, 0, 146.83, 0, 196.0, 0,
      110.0, 0, 164.81, 0, 220.0, 0, 164.81, 0,
    ],
    lead: 'synth',
    sleigh: false,
    celesta: true,
  },
  boss: {
    bpm: 142,
    melody: [
      329.63, 0, 392.0, 493.88, 0, 523.25, 493.88, 392.0,
      329.63, 0, 440.0, 523.25, 0, 587.33, 523.25, 493.88,
      293.66, 0, 349.23, 440.0, 0, 493.88, 440.0, 392.0,
      329.63, 493.88, 659.25, 0, 587.33, 523.25, 493.88, 392.0,
    ],
    bass: [
      82.41, 82.41, 0, 123.47, 82.41, 0, 164.81, 0,
      82.41, 82.41, 0, 130.81, 82.41, 0, 146.83, 0,
      73.42, 73.42, 0, 110.0, 98.0, 0, 123.47, 0,
      82.41, 0, 123.47, 146.83, 164.81, 0, 123.47, 0,
    ],
    lead: 'brass',
    sleigh: false,
    celesta: false,
  },
  party: {
    bpm: 132,
    melody: [
      698.46, 0, 880.0, 783.99, 0, 698.46, 587.33, 698.46,
      783.99, 0, 987.77, 880.0, 0, 783.99, 659.25, 783.99,
      659.25, 0, 783.99, 1046.5, 0, 880.0, 783.99, 698.46,
      587.33, 698.46, 880.0, 0, 1046.5, 0, 880.0, 0,
    ],
    bass: [
      174.61, 0, 261.63, 0, 174.61, 0, 220.0, 0,
      196.0, 0, 293.66, 0, 196.0, 0, 246.94, 0,
      130.81, 0, 196.0, 0, 174.61, 0, 220.0, 0,
      146.83, 0, 196.0, 0, 130.81, 0, 196.0, 0,
    ],
    lead: 'marimba',
    sleigh: false,
    celesta: false,
  },
};

type AudioContextCtor = typeof AudioContext;

const AUDIO_MUTED_STORAGE_KEY = 'fb_audio_muted';
const AUDIO_BGM_STORAGE_KEY = 'fb_audio_bgm';

/**
 * Pure Web Audio API procedural sound effects & party BGM synthesizer.
 * Zero external audio assets required.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private slowMoFilter: BiquadFilterNode | null = null;
  private slowMoActive = false;
  private sfxGain: GainNode | null = null;
  private sfxDestOverride: AudioNode | null = null;
  private menuPreviewGain: GainNode | null = null;
  private menuPreviewSources: AudioScheduledSourceNode[] = [];
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private bgmEnabled = true;
  private disposed = false;
  private hiddenPaused = false;
  private lastGestureUnlockMs = -Infinity;

  private bgmTimerId: number | null = null;
  private nextStepTime = 0;
  private bgmStep = 0;
  private urgentBgm = false;
  private bgmTheme: BgmTheme = 'christmas';

  private currentAmbientMap: MapId | null = null;
  private activeAmbientMap: MapId | null = null;
  private ambientStop: (() => void) | null = null;

  private readonly seenEventIds = new Set<string>();
  private readonly seenEventOrder: string[] = [];
  private readonly pendingTimers = new Set<number>();
  private readonly scratchFighterMap = new Map<string, FighterSnapshot>();
  private lastScreamMs = 0;
  private lastGustMs = 0;
  private lastBlackholePullMs = 0;
  private lastExhaustedMs = 0;
  private lastBoomMs = 0;
  private lastFireworkMs = 0;
  private lastLightningMs = 0;
  private lastBossHitMs = 0;
  private lastFootstepMs = 0;
  private lastCheerMs = 0;
  private lastHearthWarmMs = 0;

  private static activeInstance: SoundManager | null = null;

  private readonly handleVisibilityChange = (): void => {
    if (this.disposed || typeof document === 'undefined') return;
    if (document.hidden) {
      this.hiddenPaused = true;
      this.stopBgmLoop();
      this.stopMenuPreviewAudio();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.hiddenPaused) {
      this.hiddenPaused = false;
      if (this.ctx && !this.muted && this.ctx.state === 'suspended') {
        void this.ctx
          .resume()
          .then(() => {
            if (!this.disposed && !this.hiddenPaused) {
              this.syncVolumes();
              this.syncBgmLoop();
              this.syncAmbient();
            }
          })
          .catch(() => {});
      } else {
        this.syncVolumes();
        this.syncBgmLoop();
        this.syncAmbient();
      }
    }
  };

  constructor() {
    SoundManager.activeInstance = this;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        this.muted = window.localStorage.getItem(AUDIO_MUTED_STORAGE_KEY) === '1';
        this.bgmEnabled = window.localStorage.getItem(AUDIO_BGM_STORAGE_KEY) !== '0';
      }
    } catch {
      // Ignore storage access errors
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  public static playFestiveChimeActive(): void {
    SoundManager.activeInstance?.playFestiveChime();
  }

  public unlock(): void {
    if (this.disposed) return;
    SoundManager.activeInstance = this;
    this.lastGestureUnlockMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended' && !this.hiddenPaused) {
      void ctx.resume().then(() => {
        if (!this.disposed && !this.hiddenPaused) {
          this.syncVolumes();
          this.syncBgmLoop();
          this.syncAmbient();
        }
      }).catch(() => {
        // Ignore browser autoplay rejection until next user gesture
      });
    }
    this.syncVolumes();
    this.syncBgmLoop();
    this.syncAmbient();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage?.setItem(AUDIO_MUTED_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
    if (muted) {
      this.stopMenuPreviewAudio();
    }
    this.syncVolumes();
    this.syncBgmLoop();
    this.syncAmbient();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    try {
      window.localStorage?.setItem(AUDIO_BGM_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
    this.syncVolumes();
    this.syncBgmLoop();
  }

  public isBgmEnabled(): boolean {
    return this.bgmEnabled;
  }

  public setAmbientMap(map: MapId | null): void {
    this.currentAmbientMap = map;
    this.syncAmbient();
  }

  public setUrgentBgm(urgent: boolean): void {
    this.urgentBgm = urgent;
  }

  public setBgmTheme(theme: BgmTheme): void {
    this.bgmTheme = theme;
  }

  public stopMenuPreviewAudio(): void {
    for (const src of this.menuPreviewSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped source
      }
      try {
        src.disconnect();
      } catch {
        // Ignore disconnect error
      }
    }
    this.menuPreviewSources.length = 0;
    if (this.menuPreviewGain) {
      try {
        this.menuPreviewGain.disconnect();
      } catch {
        // Ignore disconnect error
      }
      this.menuPreviewGain = null;
    }
  }

  public playMenuPreviewMove(
    move: 'idle' | 'celebrate' | 'punch_combo' | 'dropkick' | 'roundhouse' | 'sprint',
    animal: AnimalId
  ): void {
    this.stopMenuPreviewAudio();
    if (this.disposed || move === 'idle') return;
    const ctx = this.readySfxContext();
    if (!ctx || !this.sfxGain) return;

    const previewBus = ctx.createGain();
    previewBus.gain.setValueAtTime(1, ctx.currentTime);
    previewBus.connect(this.sfxGain);
    this.menuPreviewGain = previewBus;
    this.sfxDestOverride = previewBus;

    const t = ctx.currentTime;
    try {
      switch (move) {
        case 'celebrate': {
          this.playAnimalVoice(animal);
          this.tone(ctx, t + 0.04, 'triangle', 659.25, 659.25, 0.1, 0.12);
          this.tone(ctx, t + 0.12, 'triangle', 880, 880, 0.12, 0.13);
          this.tone(ctx, t + 0.21, 'sine', 1174.66, 1318.5, 0.18, 0.12);
          break;
        }
        case 'punch_combo': {
          this.playJabHit(ctx, 0.85, t + 0.14);
          this.playCrossPunchHit(ctx, 0.96, t + 0.48);
          this.playUppercutHit(ctx, 1.08, t + 0.86);
          break;
        }
        case 'dropkick': {
          this.playAnimalVoice(animal);
          this.playSongPhiLaunch(ctx, 1.12, t + 0.08);
          this.playSongPhiImpact(ctx, 1.08, t + 0.34);
          // Playful bouncy plushie landing thud
          this.tone(ctx, t + 0.84, 'sine', 148, 62, 0.11, 0.18);
          this.noiseBurst(ctx, t + 0.84, 0.06, 720, 'lowpass', 0.1, 280);
          break;
        }
        case 'roundhouse': {
          this.noiseBurst(ctx, t + 0.05, 0.14, 980, 'bandpass', 0.12, 1650);
          this.playRoundhouseKick(ctx, 1.08, t + 0.18);
          this.playRoundhouseImpact(ctx, 0.92, t + 0.28);
          break;
        }
        case 'sprint': {
          const steps = 6;
          for (let i = 0; i < steps; i++) {
            const st = t + 0.08 + i * 0.25;
            const pitch = i % 2 === 0 ? 156 : 138;
            this.tone(ctx, st, 'sine', pitch, pitch * 0.56, 0.055, 0.1);
            this.noiseBurst(ctx, st, 0.04, 1150 + (i % 2) * 240, 'bandpass', 0.065, 520);
          }
          break;
        }
      }
    } finally {
      this.sfxDestOverride = null;
    }
  }

  public playFootstep(map: MapId): void {
    const now = performance.now();
    if (now - this.lastFootstepMs < 190) return;
    const ctx = this.readySfxContext();
    if (!ctx) return;
    this.lastFootstepMs = now;

    const t = ctx.currentTime;
    if (map === 'north_pole' || map === 'plaza') {
      // Crisp powder snow crunch
      this.noiseBurst(ctx, t, 0.06, 1750, 'bandpass', 0.052, 2450);
      this.tone(ctx, t, 'sine', 124, 76, 0.048, 0.04);
    } else if (map === 'iceberg' || map === 'ice_rink') {
      // Delicate skate frost scrape
      this.noiseBurst(ctx, t, 0.075, 2500, 'bandpass', 0.045, 3750);
      this.tone(ctx, t, 'triangle', 1420, 1760, 0.032, 0.018);
    } else if (
      map === 'pirate' ||
      map === 'train' ||
      map === 'candy_factory' ||
      map === 'hotpot'
    ) {
      // Hollow warm timber plank step
      this.tone(ctx, t, 'sine', 112, 68, 0.055, 0.065);
      this.noiseBurst(ctx, t, 0.035, 620, 'lowpass', 0.035, 260);
    } else if (
      map === 'submarine' ||
      map === 'skywing' ||
      map === 'blackhole' ||
      map === 'gauntlet' ||
      map === 'sky_tower'
    ) {
      // Clean metallic deck tap
      this.tone(ctx, t, 'triangle', 260, 145, 0.04, 0.042);
      this.noiseBurst(ctx, t, 0.025, 2800, 'highpass', 0.03, 1800);
    } else {
      // Stone / stadium turf step
      this.tone(ctx, t, 'sine', 144, 84, 0.045, 0.052);
      this.noiseBurst(ctx, t, 0.04, 920, 'bandpass', 0.032, 420);
    }
  }

  public playCrowdCheer(intensity = 1): void {
    const now = performance.now();
    if (now - this.lastCheerMs < 1200) return;
    const ctx = this.readySfxContext();
    if (!ctx) return;
    this.lastCheerMs = now;

    const scale = Math.max(0.5, Math.min(1.5, intensity));
    const t = ctx.currentTime;
    // Swelling filtered crowd cheer + happy stadium whistle shimmer
    this.noiseBurst(ctx, t, 0.72, 580, 'bandpass', 0.14 * scale, 1480);
    this.noiseBurst(ctx, t + 0.08, 0.68, 1080, 'bandpass', 0.11 * scale, 1960);
    this.tonePitchCurve(
      ctx,
      t + 0.04,
      'triangle',
      [
        [0, 2320],
        [0.09, 2790],
        [0.2, 2560],
        [0.34, 2880],
      ],
      0.36,
      0.065 * scale
    );
  }

  public playUiClick(): void {
    const ctx = this.readySfxContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(ctx, t, 'triangle', 660, 920, 0.055, 0.16);
    this.tone(ctx, t + 0.02, 'sine', 1120, 1320, 0.04, 0.09);
  }

  public playCapsuleOpen(): void {
    const ctx = this.readySfxContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const shimmer = [440, 554.37, 659.25, 880, 1108.73, 1318.5];
    shimmer.forEach((f, idx) => {
      this.tone(ctx, t + idx * 0.045, 'triangle', f, f * 1.04, 0.16, 0.18);
    });
    this.noiseBurst(ctx, t + 0.22, 0.12, 2600, 'highpass', 0.2, 1400);
    this.tone(ctx, t + 0.26, 'sine', 1046.5, 1567.98, 0.28, 0.24);
  }

  public playAchievement(): void {
    const ctx = this.readySfxContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1567.98];
    chord.forEach((f, idx) => {
      this.tone(ctx, t + idx * 0.06, 'triangle', f, f, 0.26, 0.2);
      this.tone(ctx, t + idx * 0.06, 'sine', f * 0.5, f * 0.5, 0.22, 0.1);
    });
  }

  public playDojoSpawn(): void {
    const ctx = this.readySfxContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.07, 1800, 'bandpass', 0.2, 850);
    this.tone(ctx, t, 'triangle', 480, 760, 0.09, 0.18);
    this.tone(ctx, t + 0.055, 'sine', 880, 1120, 0.11, 0.14);
  }

  public playReplayWhoosh(): void {
    const ctx = this.readySfxContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.28, 2200, 'bandpass', 0.24, 340);
    this.tone(ctx, t, 'sine', 520, 180, 0.26, 0.18);
    this.tone(ctx, t + 0.14, 'triangle', 660, 990, 0.16, 0.16);
  }

  public setSlowMoAudio(active: boolean): void {
    if (this.slowMoActive === active) return;
    this.slowMoActive = active;
    if (!this.ctx || !this.slowMoFilter) return;
    const t = this.ctx.currentTime;
    try {
      this.slowMoFilter.frequency.cancelScheduledValues(t);
    } catch {
      // Ignore uninitialized automation ranges
    }
    this.slowMoFilter.frequency.setTargetAtTime(active ? 520 : 20000, t, 0.045);
  }

  public playTrailerBoom(): void {
    const ctx = this.readySfxContext();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastBoomMs < 260) return;
    this.lastBoomMs = now;

    const t = ctx.currentTime;
    // Deep sub-bass drop (90Hz -> 28Hz) + impact transient
    this.tone(ctx, t, 'sine', 90, 28, 1.15, 0.44);
    this.tone(ctx, t, 'triangle', 108, 36, 0.56, 0.22);
    this.noiseBurst(ctx, t, 0.36, 380, 'lowpass', 0.28, 85);

    // Warm filtered brass swell
    const brassFilter = ctx.createBiquadFilter();
    brassFilter.type = 'lowpass';
    brassFilter.Q.setValueAtTime(1.1, t);
    brassFilter.frequency.setValueAtTime(320, t);
    brassFilter.frequency.exponentialRampToValueAtTime(1750, t + 0.42);
    brassFilter.frequency.exponentialRampToValueAtTime(480, t + 1.32);

    const brassGain = ctx.createGain();
    brassGain.gain.setValueAtTime(0.001, t);
    brassGain.gain.linearRampToValueAtTime(0.24, t + 0.26);
    brassGain.gain.exponentialRampToValueAtTime(0.001, t + 1.35);

    brassFilter.connect(brassGain);
    if (this.sfxGain) brassGain.connect(this.sfxGain);

    for (const freq of [65.41, 98.0, 130.81, 196.0]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.connect(brassFilter);
      osc.start(t);
      osc.stop(t + 1.38);
    }
  }

  public playRoundIntro(): void {
    const ctx = this.readySfxContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    // Sweeping air crane whoosh
    this.noiseBurst(ctx, t, 0.42, 260, 'bandpass', 0.22, 1900);
    this.tone(ctx, t, 'sine', 180, 520, 0.32, 0.12);
    // Heroic toy-box fanfare chord
    const notes = [261.63, 329.63, 392.0, 523.25];
    for (let i = 0; i < notes.length; i++) {
      const onset = t + 0.14 + i * 0.055;
      this.tone(ctx, onset, 'triangle', notes[i], notes[i] * 1.004, 0.38, 0.15);
      this.tone(ctx, onset, 'sine', notes[i] * 2, notes[i] * 2, 0.26, 0.06);
    }
  }

  public playFirework(): void {
    const ctx = this.readySfxContext();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastFireworkMs < 180) return;
    this.lastFireworkMs = now;

    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 420, 1850, 0.28, 0.14);
    this.noiseBurst(ctx, t, 0.26, 2800, 'bandpass', 0.1, 4600);

    const popAt = t + 0.27;
    this.tone(ctx, popAt, 'sine', 150, 48, 0.22, 0.24);
    this.noiseBurst(ctx, popAt, 0.18, 2200, 'lowpass', 0.24, 650);
    const sparkleFreqs = [1320, 1760, 2110, 2640, 1980, 2960];
    for (let i = 0; i < sparkleFreqs.length; i++) {
      const st = popAt + 0.03 + i * 0.045;
      this.tone(ctx, st, 'triangle', sparkleFreqs[i], sparkleFreqs[i] * 0.72, 0.09, 0.075);
      this.noiseBurst(ctx, st, 0.055, 4200, 'highpass', 0.09, 2600);
    }
  }

  public playLightningCrack(): void {
    const ctx = this.readySfxContext();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastLightningMs < 140) return;
    this.lastLightningMs = now;

    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.09, 3600, 'highpass', 0.34, 1400);
    this.tone(ctx, t, 'sawtooth', 1650, 210, 0.11, 0.19);
    this.tone(ctx, t + 0.025, 'square', 980, 150, 0.09, 0.11);
    this.noiseBurst(ctx, t + 0.04, 0.56, 320, 'lowpass', 0.28, 70);
    this.tone(ctx, t + 0.03, 'sine', 96, 34, 0.45, 0.24);
  }

  public playAnimalVoice(animal: AnimalId): void {
    const ctx = this.readySfxContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const safeAnimal = normalizeAnimalId(animal);

    switch (safeAnimal) {
      case 'corgi': {
        // Two bouncy playful barks ("arf-arf!")
        this.formantNote(ctx, t, 'sawtooth', 410, 560, 320, 900, 0.09, 0.22);
        this.formantNote(ctx, t + 0.13, 'sawtooth', 450, 620, 350, 980, 0.1, 0.24);
        break;
      }
      case 'croc': {
        // Playful snappy chomp + low friendly growl
        this.noiseBurst(ctx, t, 0.035, 1800, 'bandpass', 0.28);
        this.formantNote(ctx, t + 0.04, 'sawtooth', 170, 210, 130, 520, 0.18, 0.24);
        break;
      }
      case 'otter': {
        // Bubbly ascending triple chirp
        this.tone(ctx, t, 'sine', 820, 1260, 0.055, 0.19);
        this.tone(ctx, t + 0.065, 'sine', 960, 1520, 0.055, 0.2);
        this.tone(ctx, t + 0.13, 'sine', 1120, 1740, 0.075, 0.18);
        break;
      }
      case 'dino': {
        // Cute mini-T-Rex cheeky growl + tail chirp
        this.formantNote(ctx, t, 'sawtooth', 145, 210, 110, 560, 0.21, 0.26);
        this.noiseBurst(ctx, t + 0.02, 0.12, 950, 'bandpass', 0.14, 480);
        this.tone(ctx, t + 0.15, 'triangle', 320, 520, 0.08, 0.15);
        break;
      }
      case 'golden': {
        // Warm cheerful golden retriever woof ("woof-woof!")
        this.formantNote(ctx, t, 'sawtooth', 265, 395, 225, 760, 0.115, 0.23);
        this.tone(ctx, t, 'sine', 155, 215, 0.1, 0.12);
        this.formantNote(ctx, t + 0.14, 'sawtooth', 310, 470, 260, 880, 0.125, 0.24);
        this.tone(ctx, t + 0.14, 'sine', 180, 240, 0.11, 0.12);
        break;
      }
      case 'husky': {
        // Hilarious expressive husky "a-WOOO-oooh!" dramatic pitch-sliding howl
        this.formantNote(ctx, t, 'sawtooth', 290, 480, 360, 920, 0.09, 0.17);
        this.tonePitchCurve(
          ctx,
          t + 0.06,
          'triangle',
          [
            [0, 340],
            [0.1, 650],
            [0.23, 775],
            [0.33, 670],
            [0.44, 745],
            [0.59, 395],
          ],
          0.61,
          0.25
        );
        this.tonePitchCurve(
          ctx,
          t + 0.07,
          'sine',
          [
            [0, 680],
            [0.12, 1290],
            [0.26, 1520],
            [0.57, 790],
          ],
          0.58,
          0.08
        );
        break;
      }
    }
  }

  public handleEvents(events: GameEvent[], fighters: FighterSnapshot[]): void {
    if (!events || events.length === 0 || this.disposed) return;
    const ctx = this.readySfxContext();
    if (!ctx) return;

    const fighterMap = this.scratchFighterMap;
    fighterMap.clear();
    for (const f of fighters) {
      fighterMap.set(f.id, f);
    }

    for (const ev of events) {
      if (this.seenEventIds.has(ev.id)) continue;
      this.rememberEvent(ev.id);

      const intensity = Math.max(0.4, Math.min(1.6, ev.intensity ?? 1));
      switch (ev.type) {
        case 'hit': {
          if (ev.text === '💔 VỠ KHIÊN!') {
            this.playGuardBreak(ctx, intensity);
          } else if (ev.text === 'BOING!') {
            this.playBoing(ctx, intensity);
          } else if (!ev.weaponType && ev.text === 'SONG PHI CƯỚC!') {
            this.playSongPhiImpact(ctx, intensity);
          } else if (!ev.weaponType && ev.text === 'ĐÁ XOAY!') {
            this.playRoundhouseImpact(ctx, intensity);
          } else if (!ev.weaponType && ev.text === 'ĐÁ THẲNG!') {
            this.playSnapKickImpact(ctx, intensity);
          } else if (
            !ev.weaponType &&
            (ev.moveVariant === 2 || ev.text === 'MÓC HÀM!' || ev.text === 'MEGA POW!')
          ) {
            this.playUppercutHit(ctx, intensity);
          } else if (!ev.weaponType && (ev.moveVariant === 1 || ev.text === 'CHÁT!')) {
            this.playCrossPunchHit(ctx, intensity);
          } else if (!ev.weaponType && (ev.moveVariant === 0 || ev.text === 'BỐP!')) {
            this.playJabHit(ctx, intensity);
          } else {
            this.playHitWeapon(ctx, ev.weaponType, intensity);
            if (ev.weaponType && ev.moveVariant === 2) {
              // Crisp combo finisher accent for 3rd consecutive weapon swing
              this.noiseBurst(ctx, ctx.currentTime + 0.015, 0.055, 2500, 'bandpass', 0.14 * intensity, 1100);
            }
          }
          break;
        }
        case 'headbutt': {
          this.playHeadbutt(ctx, intensity);
          break;
        }
        case 'dropkick': {
          const kickVariant =
            ev.moveVariant ??
            (ev.text === 'SONG PHI CƯỚC!' || intensity >= 1.3
              ? 2
              : ev.text === 'ĐÁ XOAY!'
              ? 1
              : 0);
          if (kickVariant === 2) {
            this.playSongPhiLaunch(ctx, intensity);
          } else if (kickVariant === 1) {
            this.playRoundhouseKick(ctx, intensity);
          } else {
            this.playSnapKick(ctx, intensity);
          }
          break;
        }
        case 'grab': {
          this.playGrab(ctx);
          break;
        }
        case 'throw': {
          this.playThrow(ctx);
          break;
        }
        case 'ko': {
          this.playKo(ctx);
          const victim =
            (ev.targetId ? fighterMap.get(ev.targetId) : undefined) ??
            (ev.actorId ? fighterMap.get(ev.actorId) : undefined);
          const animal = ev.animal ?? victim?.animal;
          if (animal) {
            this.scheduleVoiceDelayed(animal, 90);
          }
          break;
        }
        case 'wake': {
          this.playWake(ctx);
          break;
        }
        case 'pickup': {
          this.playPickup(ctx);
          break;
        }
        case 'weaponDrop': {
          this.playWeaponDrop(ctx);
          break;
        }
        case 'powerup': {
          this.playPowerup(ctx);
          break;
        }
        case 'explosion': {
          this.playExplosion(ctx, intensity);
          break;
        }
        case 'splash': {
          this.playSplash(ctx);
          break;
        }
        case 'fallout': {
          this.playFallout(ctx);
          break;
        }
        case 'emote': {
          const actor = ev.actorId ? fighterMap.get(ev.actorId) : undefined;
          const animal = ev.animal ?? actor?.animal;
          if (animal) {
            this.playAnimalVoice(animal);
          }
          break;
        }
        case 'roundStart': {
          this.playRoundStart(ctx);
          break;
        }
        case 'roundEnd': {
          this.playRoundEnd(ctx);
          break;
        }
        case 'matchEnd': {
          this.playMatchEnd(ctx);
          break;
        }
        case 'freeze': {
          this.playFreeze(ctx);
          break;
        }
        case 'shock': {
          this.playShock(ctx);
          break;
        }
        case 'plunger': {
          this.playPlunger(ctx);
          break;
        }
        case 'slip': {
          this.playSlip(ctx);
          break;
        }
        case 'goal': {
          this.playGoal(ctx);
          break;
        }
        case 'ledge': {
          this.playLedge(ctx);
          break;
        }
        case 'spectatorThrow': {
          this.playSpectatorThrow(ctx);
          break;
        }
        case 'dodge': {
          this.playDodge(ctx);
          break;
        }
        case 'parry': {
          this.playParry(ctx, ev.text === '🛡️ PHẢN ĐẠN!' || ev.text === '🛡️ PHẢN CẦU!');
          break;
        }
        case 'clash': {
          this.playClash(ctx);
          break;
        }
        case 'chargeHit': {
          this.playChargeHit(ctx, intensity);
          break;
        }
        case 'crateBreak': {
          this.playCrateBreak(ctx);
          break;
        }
        case 'cannon': {
          this.playCannon(ctx);
          break;
        }
        case 'jumpPad': {
          this.playJumpPad(ctx);
          break;
        }
        case 'chaosEvent': {
          this.playChaosEvent(ctx);
          break;
        }
        case 'photoSnap': {
          this.playPhotoSnap(ctx);
          break;
        }
        case 'scream': {
          const actor = ev.actorId ? fighterMap.get(ev.actorId) : undefined;
          this.playFallScream(ctx, ev.animal ?? actor?.animal, intensity);
          break;
        }
        case 'selfBonk': {
          this.playSelfBonk(ctx);
          break;
        }
        case 'disarm': {
          this.playDisarm(ctx);
          break;
        }
        case 'gust': {
          this.playGust(ctx, intensity);
          break;
        }
        case 'fogCough': {
          this.playFogCough(ctx);
          break;
        }
        case 'candyScore': {
          this.playCandyScore(ctx);
          break;
        }
        case 'blackholePull': {
          this.playBlackholePull(ctx, intensity);
          break;
        }
        case 'exhausted': {
          this.playExhausted(ctx);
          break;
        }
        case 'swimSplash': {
          this.playSwimSplash(ctx);
          break;
        }
        case 'mapVoteWin': {
          this.playMapVoteWin(ctx);
          break;
        }
        case 'ultimate': {
          this.playUltimate(ctx);
          break;
        }
        case 'bossHit': {
          this.playBossHit(ctx, intensity);
          break;
        }
        case 'bossPhase': {
          this.playBossPhase(ctx);
          break;
        }
        case 'bossDefeat': {
          this.playBossDefeat(ctx);
          break;
        }
        case 'revive': {
          this.playRevive(ctx);
          break;
        }
        case 'tileBreak': {
          this.playTileBreak(ctx);
          break;
        }
        case 'glassBreak': {
          this.playGlassBreak(ctx);
          break;
        }
        case 'raceCheckpoint': {
          this.playRaceCheckpoint(ctx);
          break;
        }
        case 'raceFinish': {
          this.playRaceFinish(ctx);
          break;
        }
        case 'plazaGacha': {
          this.playPlazaGacha(ctx);
          break;
        }
        case 'sleighDrop': {
          this.playSleighDrop(ctx, intensity);
          break;
        }
        case 'hearthWarm': {
          this.playHearthWarm(ctx);
          break;
        }
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (SoundManager.activeInstance === this) {
      SoundManager.activeInstance = null;
    }
    this.stopMenuPreviewAudio();
    this.stopBgmLoop();
    this.stopAmbient();
    for (const tid of this.pendingTimers) {
      window.clearTimeout(tid);
    }
    this.pendingTimers.clear();
    this.scratchFighterMap.clear();
    if (this.ctx) {
      void this.ctx.close().catch(() => {
        // Ignore close errors
      });
      this.ctx = null;
    }
    this.masterGain = null;
    this.slowMoFilter = null;
    this.slowMoActive = false;
    this.sfxGain = null;
    this.bgmGain = null;
    this.noiseBuffer = null;
    this.seenEventIds.clear();
    this.seenEventOrder.length = 0;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const win = window as Window & { webkitAudioContext?: AudioContextCtor };
    const Ctor = window.AudioContext ?? win.webkitAudioContext;
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(5, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.18, ctx.currentTime);

      const master = ctx.createGain();
      const slowMoFilter = ctx.createBiquadFilter();
      slowMoFilter.type = 'lowpass';
      slowMoFilter.Q.setValueAtTime(0.85, ctx.currentTime);
      slowMoFilter.frequency.setValueAtTime(this.slowMoActive ? 520 : 20000, ctx.currentTime);
      const sfx = ctx.createGain();
      const bgm = ctx.createGain();

      sfx.gain.setValueAtTime(0.82, ctx.currentTime);
      bgm.gain.setValueAtTime(this.bgmEnabled ? 0.24 : 0, ctx.currentTime);
      master.gain.setValueAtTime(this.muted ? 0 : 0.9, ctx.currentTime);

      sfx.connect(compressor);
      bgm.connect(compressor);
      compressor.connect(master);
      master.connect(slowMoFilter);
      slowMoFilter.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.slowMoFilter = slowMoFilter;
      this.sfxGain = sfx;
      this.bgmGain = bgm;
      this.noiseBuffer = this.createNoiseBuffer(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private readySfxContext(): AudioContext | null {
    if (this.disposed || this.muted || this.hiddenPaused) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Wait for next gesture
      });
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      // Allow scheduling immediately inside the unlocking user gesture so the first click SFX isn't dropped
      if (now - this.lastGestureUnlockMs < 140) {
        return ctx;
      }
      return null;
    }
    return ctx;
  }

  private getSfxDest(): AudioNode | null {
    return this.sfxDestOverride ?? this.sfxGain;
  }

  private trackPreviewSource(src: AudioScheduledSourceNode): void {
    if (this.sfxDestOverride && this.sfxDestOverride === this.menuPreviewGain) {
      this.menuPreviewSources.push(src);
    }
  }

  private syncVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.bgmGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.9, t, 0.02);
    this.bgmGain.gain.setTargetAtTime(this.bgmEnabled && !this.muted ? 0.24 : 0, t, 0.04);
  }

  private syncBgmLoop(): void {
    const shouldRun =
      !this.disposed && !this.muted && !this.hiddenPaused && this.bgmEnabled && this.ctx !== null;
    if (shouldRun && this.bgmTimerId === null) {
      if (this.ctx) {
        this.nextStepTime = this.ctx.currentTime + 0.05;
      }
      this.bgmTimerId = window.setInterval(() => this.scheduleBgmAhead(), 90);
    } else if (!shouldRun && this.bgmTimerId !== null) {
      this.stopBgmLoop();
    }
  }

  private stopBgmLoop(): void {
    if (this.bgmTimerId !== null) {
      window.clearInterval(this.bgmTimerId);
      this.bgmTimerId = null;
    }
  }

  private scheduleBgmAhead(): void {
    const ctx = this.ctx;
    const bgmGain = this.bgmGain;
    if (!ctx || !bgmGain || ctx.state !== 'running' || this.muted || !this.bgmEnabled) return;

    const pattern = BGM_PATTERNS[this.bgmTheme];
    const baseStepDur = 60 / pattern.bpm / 2;
    const stepDur = this.urgentBgm ? baseStepDur / 1.24 : baseStepDur;
    if (this.nextStepTime < ctx.currentTime - 0.5) {
      this.nextStepTime = ctx.currentTime + 0.04;
    }

    while (this.nextStepTime < ctx.currentTime + 0.25) {
      const idx = this.bgmStep % 32;
      const mel = pattern.melody[idx];
      const bass = pattern.bass[idx];

      if (mel > 0) {
        this.playBgmLeadNote(ctx, bgmGain, this.nextStepTime, mel, 0.22, 0.155, pattern.lead);
        if (pattern.celesta && (idx % 4 === 0 || idx === 11 || idx === 29)) {
          this.playCelestaSparkle(ctx, bgmGain, this.nextStepTime, mel * 2, 0.036);
        }
      }
      if (bass > 0) {
        const bassVol = pattern.lead === 'brass' ? 0.22 : 0.19;
        this.playBouncyBass(ctx, bgmGain, this.nextStepTime, bass, 0.18, bassVol);
      }
      if (idx % 2 === 1) {
        this.playShaker(ctx, bgmGain, this.nextStepTime, pattern.lead === 'brass' ? 0.055 : 0.042);
        if (pattern.sleigh) {
          this.playSleighBell(ctx, bgmGain, this.nextStepTime, idx % 4 === 3 ? 0.036 : 0.024);
        }
      }

      this.bgmStep = (this.bgmStep + 1) % 32;
      this.nextStepTime += stepDur;
    }
  }

  private playBgmLeadNote(
    ctx: AudioContext,
    dest: AudioNode,
    t: number,
    freq: number,
    dur: number,
    vol: number,
    lead: BgmPatternSpec['lead']
  ): void {
    if (lead === 'marimba') {
      this.playMarimbaNote(ctx, dest, t, freq, dur, vol);
      return;
    }
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = lead === 'brass' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(lead === 'brass' ? 2.2 : 1.4, t);
    filter.frequency.setValueAtTime(lead === 'brass' ? 1650 : 2200, t);
    filter.frequency.exponentialRampToValueAtTime(lead === 'brass' ? 680 : 1200, t + dur);

    const v = lead === 'brass' ? vol * 0.72 : vol * 0.85;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private playSleighDrop(ctx: AudioContext, intensity = 1): void {
    if (!this.sfxGain) return;
    const t = ctx.currentTime;
    const notes = [880, 1046.5, 1318.5, 1567.98, 2093.0];
    notes.forEach((freq, idx) => {
      this.playCelestaSparkle(ctx, this.sfxGain!, t + idx * 0.045, freq, 0.1 * Math.min(1.2, intensity));
    });
    this.playSleighBell(ctx, this.sfxGain, t + 0.02, 0.095);
    this.playSleighBell(ctx, this.sfxGain, t + 0.14, 0.085);
    this.playSleighBell(ctx, this.sfxGain, t + 0.25, 0.07);
  }

  private playHearthWarm(ctx: AudioContext): void {
    const now = performance.now();
    if (now - this.lastHearthWarmMs < 600) return;
    this.lastHearthWarmMs = now;
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 261.63, 293.66, 0.22, 0.055);
    this.tone(ctx, t + 0.05, 'triangle', 392.0, 440.0, 0.2, 0.04);
    this.noiseBurst(ctx, t + 0.02, 0.045, 2900, 'highpass', 0.032, 1800);
  }

  public playFestiveChime(): void {
    const ctx = this.readySfxContext();
    if (!ctx || !this.sfxGain) return;
    const t = ctx.currentTime;
    const notes = [1046.5, 1318.5, 1567.98, 2093.0];
    for (let i = 0; i < notes.length; i++) {
      this.playCelestaSparkle(ctx, this.sfxGain, t + i * 0.052, notes[i], 0.12 - i * 0.012);
    }
    this.playSleighBell(ctx, this.sfxGain, t + 0.02, 0.085);
    this.playSleighBell(ctx, this.sfxGain, t + 0.13, 0.07);
  }

  private playCelestaSparkle(
    ctx: AudioContext,
    dest: AudioNode,
    t: number,
    freq: number,
    vol: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.min(4800, freq), t);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  private playSleighBell(ctx: AudioContext, dest: AudioNode, t: number, vol: number): void {
    const jingle = ctx.createOscillator();
    const jg = ctx.createGain();
    jingle.type = 'sine';
    jingle.frequency.setValueAtTime(4186, t);
    jg.gain.setValueAtTime(0.001, t);
    jg.gain.linearRampToValueAtTime(vol * 0.45, t + 0.004);
    jg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    jingle.connect(jg);
    jg.connect(dest);
    jingle.start(t);
    jingle.stop(t + 0.1);

    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(3.2, t);
    filter.frequency.setValueAtTime(6600, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + 0.095);
  }

  private playMarimbaNote(
    ctx: AudioContext,
    dest: AudioNode,
    t: number,
    freq: number,
    dur: number,
    vol: number
  ): void {
    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    harm.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    harm.frequency.setValueAtTime(freq * 4, t);

    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0.14, t);
    hg.gain.exponentialRampToValueAtTime(0.001, t + 0.045);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(g);
    harm.connect(hg);
    hg.connect(g);
    g.connect(dest);

    osc.start(t);
    harm.start(t);
    osc.stop(t + dur + 0.02);
    harm.stop(t + 0.06);
  }

  private playBouncyBass(
    ctx: AudioContext,
    dest: AudioNode,
    t: number,
    freq: number,
    dur: number,
    vol: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.06, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.035);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private playShaker(ctx: AudioContext, dest: AudioNode, t: number, vol: number): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(5200, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + 0.055);
  }

  private playHitWeapon(ctx: AudioContext, weapon: WeaponType | undefined, intensity: number): void {
    const t = ctx.currentTime;
    switch (weapon) {
      case 'pan': {
        // Resonant metallic FM clang BONK!
        const carrier = ctx.createOscillator();
        const mod = ctx.createOscillator();
        const modGain = ctx.createGain();
        const g = ctx.createGain();

        carrier.type = 'triangle';
        carrier.frequency.setValueAtTime(340, t);
        carrier.frequency.exponentialRampToValueAtTime(280, t + 0.42);

        mod.type = 'sine';
        mod.frequency.setValueAtTime(598, t);
        modGain.gain.setValueAtTime(540 * intensity, t);
        modGain.gain.exponentialRampToValueAtTime(18, t + 0.32);

        g.gain.setValueAtTime(0.36 * intensity, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);

        mod.connect(modGain);
        modGain.connect(carrier.frequency);
        carrier.connect(g);
        if (this.sfxGain) g.connect(this.sfxGain);

        mod.start(t);
        carrier.start(t);
        mod.stop(t + 0.5);
        carrier.stop(t + 0.5);

        this.tone(ctx, t, 'sine', 910, 860, 0.28, 0.14 * intensity);
        this.noiseBurst(ctx, t, 0.05, 1600, 'bandpass', 0.18 * intensity);
        break;
      }
      case 'bat': {
        // Crisp woody baseball crack!
        this.noiseBurst(ctx, t, 0.055, 2200, 'bandpass', 0.34 * intensity);
        this.tone(ctx, t, 'triangle', 520, 175, 0.11, 0.3 * intensity);
        this.tone(ctx, t + 0.015, 'sine', 960, 420, 0.07, 0.14 * intensity);
        break;
      }
      case 'mallet': {
        // Giant rubbery squeak + deep cartoonish thud!
        this.tonePitchCurve(
          ctx,
          t,
          'sine',
          [
            [0, 920],
            [0.045, 1720],
            [0.095, 1080],
            [0.14, 1480],
          ],
          0.16,
          0.26 * intensity
        );
        this.tone(ctx, t, 'sine', 165, 52, 0.2, 0.36 * intensity);
        this.noiseBurst(ctx, t, 0.07, 700, 'lowpass', 0.22 * intensity);
        break;
      }
      case 'nunchucks': {
        // Rapid martial-arts wood clack + snapping whip
        this.noiseBurst(ctx, t, 0.04, 2400, 'bandpass', 0.26 * intensity, 1200);
        this.tone(ctx, t, 'triangle', 680, 320, 0.07, 0.26 * intensity);
        this.tone(ctx, t + 0.055, 'triangle', 820, 390, 0.07, 0.24 * intensity);
        break;
      }
      case 'shovel': {
        // Metallic flat steel CLANG-SHING scoop!
        this.tone(ctx, t, 'triangle', 460, 290, 0.24, 0.28 * intensity);
        this.tone(ctx, t + 0.01, 'sine', 1180, 980, 0.22, 0.16 * intensity);
        this.noiseBurst(ctx, t, 0.06, 2800, 'highpass', 0.2 * intensity, 1400);
        break;
      }
      case 'sticky_bomb': {
        // Squishy suction splat + lock beep
        this.tone(ctx, t, 'sine', 240, 520, 0.08, 0.22 * intensity);
        this.tone(ctx, t + 0.06, 'square', 1320, 1320, 0.05, 0.1 * intensity);
        break;
      }
      case 'leaf_blower': {
        // Puffy wind air thump
        this.noiseBurst(ctx, t, 0.09, 1300, 'bandpass', 0.18 * intensity, 650);
        break;
      }
      default: {
        // Punchy cartoon thump + snappy pop
        this.tone(ctx, t, 'sine', 195, 58, 0.14, 0.34 * intensity);
        this.tone(ctx, t, 'triangle', 360, 120, 0.08, 0.18 * intensity);
        this.noiseBurst(ctx, t, 0.04, 1200, 'bandpass', 0.18 * intensity);
        break;
      }
    }
  }

  private playBoing(ctx: AudioContext, intensity: number): void {
    const t = ctx.currentTime;
    this.tonePitchCurve(
      ctx,
      t,
      'sine',
      [
        [0, 220],
        [0.05, 580],
        [0.11, 360],
        [0.17, 490],
      ],
      0.2,
      0.22 * intensity
    );
  }

  private playHeadbutt(ctx: AudioContext, intensity: number): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 240, 72, 0.16, 0.35 * intensity);
    this.tone(ctx, t, 'triangle', 460, 190, 0.09, 0.2 * intensity);
    this.noiseBurst(ctx, t, 0.045, 900, 'bandpass', 0.15 * intensity);
  }

  private playJabHit(ctx: AudioContext, intensity: number, startTime = ctx.currentTime): void {
    const t = startTime;
    // Fast crisp barehand left-jab pop
    this.tone(ctx, t, 'sine', 230, 82, 0.09, 0.28 * intensity);
    this.tone(ctx, t, 'triangle', 460, 195, 0.055, 0.16 * intensity);
    this.noiseBurst(ctx, t, 0.036, 1550, 'bandpass', 0.19 * intensity, 900);
  }

  private playCrossPunchHit(ctx: AudioContext, intensity: number, startTime = ctx.currentTime): void {
    const t = startTime;
    // Snappy right power cross crack + meaty mid thump
    this.tone(ctx, t, 'sine', 195, 56, 0.135, 0.36 * intensity);
    this.tone(ctx, t, 'triangle', 390, 130, 0.085, 0.22 * intensity);
    this.noiseBurst(ctx, t, 0.048, 1950, 'bandpass', 0.26 * intensity, 950);
  }

  private playUppercutHit(ctx: AudioContext, intensity: number, startTime = ctx.currentTime): void {
    const t = startTime;
    // Rising martial-arts uppercut: upward whoosh + deep sub-thump + bright launcher crack
    this.noiseBurst(ctx, t, 0.12, 900, 'bandpass', 0.22 * intensity, 2600);
    this.tone(ctx, t, 'sine', 170, 44, 0.2, 0.42 * intensity);
    this.tone(ctx, t + 0.01, 'triangle', 280, 740, 0.14, 0.2 * intensity);
    this.noiseBurst(ctx, t + 0.015, 0.055, 2400, 'bandpass', 0.28 * intensity, 1200);
    this.tone(ctx, t + 0.03, 'sine', 820, 1280, 0.11, 0.12 * intensity);
  }

  private playSnapKick(ctx: AudioContext, intensity: number, startTime = ctx.currentTime): void {
    const t = startTime;
    // Tight crisp front snap-kick cloth whip
    this.noiseBurst(ctx, t, 0.14, 1850, 'bandpass', 0.24 * intensity, 680);
    this.tone(ctx, t, 'triangle', 310, 560, 0.09, 0.14 * intensity);
  }

  private playSnapKickImpact(ctx: AudioContext, intensity: number, startTime = ctx.currentTime): void {
    const t = startTime;
    this.tone(ctx, t, 'sine', 205, 62, 0.13, 0.34 * intensity);
    this.noiseBurst(ctx, t, 0.05, 1700, 'bandpass', 0.24 * intensity, 760);
    this.tone(ctx, t + 0.01, 'triangle', 480, 210, 0.075, 0.18 * intensity);
  }

  private playRoundhouseKick(ctx: AudioContext, intensity: number, startTime = ctx.currentTime): void {
    const t = startTime;
    // Wide 360° Doppler whirlwind sweep + whipping leg snap
    this.noiseBurst(ctx, t, 0.24, 920, 'bandpass', 0.28 * intensity, 2350);
    this.noiseBurst(ctx, t + 0.08, 0.16, 2200, 'bandpass', 0.22 * intensity, 720);
    this.tonePitchCurve(
      ctx,
      t,
      'sine',
      [
        [0, 260],
        [0.09, 640],
        [0.2, 340],
      ],
      0.22,
      0.16 * intensity
    );
  }

  private playRoundhouseImpact(ctx: AudioContext, intensity: number, startTime = ctx.currentTime): void {
    const t = startTime;
    // Crisp spinning heel-crack + punchy wind thud
    this.tone(ctx, t, 'sine', 180, 50, 0.17, 0.4 * intensity);
    this.noiseBurst(ctx, t, 0.065, 2250, 'bandpass', 0.3 * intensity, 880);
    this.tone(ctx, t + 0.012, 'triangle', 620, 240, 0.1, 0.2 * intensity);
  }

  private playSongPhiLaunch(ctx: AudioContext, intensity: number, startTime = ctx.currentTime): void {
    const t = startTime;
    // Iconic SONG PHI CƯỚC aerial launch: rising jet whistle + twin kinetic whoosh!
    this.noiseBurst(ctx, t, 0.28, 1200, 'bandpass', 0.32 * intensity, 3100);
    this.noiseBurst(ctx, t + 0.06, 0.22, 2400, 'bandpass', 0.24 * intensity, 680);
    this.tonePitchCurve(
      ctx,
      t,
      'sine',
      [
        [0, 320],
        [0.09, 860],
        [0.2, 1180],
        [0.28, 560],
      ],
      0.29,
      0.2 * intensity
    );
    this.tone(ctx, t + 0.03, 'triangle', 210, 95, 0.14, 0.22 * intensity);
  }

  private playSongPhiImpact(ctx: AudioContext, intensity: number, startTime = ctx.currentTime): void {
    const t = startTime;
    // Explosive double-leg Song Phi Cuoc slam: twin layered cracks + heroic sub-boom + comic shimmer
    this.tone(ctx, t, 'sine', 165, 38, 0.24, 0.46 * intensity);
    this.noiseBurst(ctx, t, 0.05, 2400, 'bandpass', 0.32 * intensity, 1100);
    this.noiseBurst(ctx, t + 0.032, 0.065, 2850, 'bandpass', 0.3 * intensity, 1250);
    this.tone(ctx, t + 0.01, 'triangle', 540, 175, 0.13, 0.24 * intensity);
    this.tone(ctx, t + 0.035, 'sine', 920, 1420, 0.12, 0.13 * intensity);
  }

  private playGrab(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 280, 520, 0.07, 0.18);
  }

  private playThrow(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.18, 1900, 'bandpass', 0.22, 550);
    this.tone(ctx, t, 'triangle', 290, 660, 0.14, 0.15);
  }

  private playKo(ctx: AudioContext): void {
    const t = ctx.currentTime;
    // Spinning dizzy chime cascade
    const notes = [1046.5, 880, 987.77, 783.99, 932.33, 698.46, 830.61];
    notes.forEach((freq, i) => {
      const start = t + i * 0.075;
      this.tone(ctx, start, 'sine', freq, freq * 0.96, 0.18, 0.17);
      this.tone(ctx, start, 'triangle', freq * 2, freq * 1.94, 0.1, 0.06);
    });
  }

  private playWake(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 330, 740, 0.16, 0.2);
    this.tone(ctx, t + 0.07, 'triangle', 520, 880, 0.12, 0.14);
  }

  private playPickup(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'triangle', 523.25, 523.25, 0.08, 0.2);
    this.tone(ctx, t + 0.065, 'triangle', 783.99, 820, 0.12, 0.22);
  }

  private playWeaponDrop(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 880, 520, 0.2, 0.1);
  }

  private playPowerup(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const arp = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5];
    arp.forEach((freq, i) => {
      this.tone(ctx, t + i * 0.055, 'triangle', freq, freq * 1.02, 0.16, 0.2);
    });
  }

  private playExplosion(ctx: AudioContext, intensity: number): void {
    const t = ctx.currentTime;
    // Sub-bass boom
    this.tone(ctx, t, 'sine', 135, 30, 0.52, 0.52 * intensity);
    this.tone(ctx, t, 'triangle', 95, 28, 0.42, 0.34 * intensity);
    // Roaring filtered noise crackle
    this.noiseBurst(ctx, t, 0.48, 1200, 'lowpass', 0.44 * intensity, 160);
    this.noiseBurst(ctx, t, 0.22, 2600, 'bandpass', 0.24 * intensity, 700);
  }

  private playSplash(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.42, 1800, 'bandpass', 0.34, 420);
    // Bubbly cartoon pops
    this.tone(ctx, t + 0.06, 'sine', 420, 820, 0.07, 0.14);
    this.tone(ctx, t + 0.14, 'sine', 540, 1060, 0.07, 0.12);
    this.tone(ctx, t + 0.22, 'sine', 660, 1240, 0.06, 0.1);
  }

  private playFallout(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 880, 175, 0.48, 0.24);
    this.tone(ctx, t + 0.04, 'triangle', 660, 140, 0.42, 0.1);
  }

  private playRoundStart(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'triangle', 523.25, 523.25, 0.1, 0.2);
    this.tone(ctx, t + 0.1, 'triangle', 659.25, 659.25, 0.1, 0.2);
    this.tone(ctx, t + 0.2, 'triangle', 783.99, 783.99, 0.2, 0.24);
  }

  private playRoundEnd(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const fanfare = [
      [0, 523.25, 0.12],
      [0.11, 659.25, 0.12],
      [0.22, 783.99, 0.14],
      [0.35, 1046.5, 0.38],
    ] as const;
    for (const [offset, freq, dur] of fanfare) {
      this.tone(ctx, t + offset, 'triangle', freq, freq, dur, 0.24);
      this.tone(ctx, t + offset, 'sine', freq * 0.5, freq * 0.5, dur, 0.14);
    }
  }

  private playMatchEnd(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const fanfare = [
      [0, 523.25, 0.11],
      [0.1, 659.25, 0.11],
      [0.2, 783.99, 0.11],
      [0.31, 1046.5, 0.22],
      [0.52, 783.99, 0.12],
      [0.64, 1046.5, 0.55],
    ] as const;
    for (const [offset, freq, dur] of fanfare) {
      this.tone(ctx, t + offset, 'triangle', freq, freq, dur, 0.26);
      this.tone(ctx, t + offset, 'sine', freq * 1.5, freq * 1.5, dur * 0.85, 0.08);
    }
  }

  private playFreeze(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.16, 3600, 'highpass', 0.24, 1900);
    this.tone(ctx, t, 'sine', 1760, 2480, 0.12, 0.18);
    this.tone(ctx, t + 0.055, 'triangle', 2217, 1860, 0.18, 0.15);
    this.tone(ctx, t + 0.11, 'sine', 2637, 2960, 0.14, 0.11);
  }

  private playShock(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.18, 4200, 'bandpass', 0.28, 1600);
    this.tone(ctx, t, 'sawtooth', 145, 118, 0.2, 0.22);
    this.tonePitchCurve(
      ctx,
      t,
      'square',
      [
        [0, 640],
        [0.04, 1280],
        [0.08, 430],
        [0.13, 1020],
        [0.18, 520],
      ],
      0.2,
      0.13
    );
  }

  private playPlunger(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 190, 740, 0.09, 0.28);
    this.tonePitchCurve(
      ctx,
      t + 0.07,
      'triangle',
      [
        [0, 480],
        [0.05, 290],
        [0.11, 560],
      ],
      0.14,
      0.18
    );
    this.noiseBurst(ctx, t, 0.04, 900, 'bandpass', 0.18);
  }

  private playSlip(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tonePitchCurve(
      ctx,
      t,
      'sine',
      [
        [0, 360],
        [0.08, 1180],
        [0.2, 220],
      ],
      0.24,
      0.26
    );
    this.tone(ctx, t + 0.2, 'sine', 140, 64, 0.12, 0.22);
  }

  private playGoal(ctx: AudioContext): void {
    const t = ctx.currentTime;
    // Referee double whistle + tri-chord stadium airhorn + roaring crowd
    this.tone(ctx, t, 'sine', 2680, 2840, 0.14, 0.18);
    this.tone(ctx, t + 0.16, 'sine', 2740, 2600, 0.22, 0.17);
    for (const hornFreq of [220, 277.18, 329.63]) {
      this.tone(ctx, t + 0.05, 'sawtooth', hornFreq, hornFreq * 0.99, 0.56, 0.11);
    }
    this.noiseBurst(ctx, t + 0.06, 0.72, 950, 'bandpass', 0.28, 1450);
  }

  private playLedge(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'triangle', 320, 660, 0.11, 0.2);
    this.noiseBurst(ctx, t, 0.07, 1300, 'bandpass', 0.14, 650);
  }

  private playSpectatorThrow(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 420, 140, 0.11, 0.22);
    this.noiseBurst(ctx, t + 0.02, 0.12, 1450, 'bandpass', 0.25, 420);
  }

  private playDodge(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.14, 1100, 'bandpass', 0.2, 2800);
    this.tone(ctx, t, 'sine', 380, 720, 0.1, 0.14);
  }

  private playParry(ctx: AudioContext, isReflect = false): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'triangle', isReflect ? 1046.5 : 880, isReflect ? 2093 : 1760, 0.18, 0.25);
    this.tone(ctx, t + 0.02, 'sine', isReflect ? 1567.98 : 1318.5, isReflect ? 2637 : 1975, 0.24, 0.24);
    this.noiseBurst(ctx, t, 0.08, isReflect ? 4200 : 3400, 'bandpass', 0.26, 1400);
  }

  private playGuardBreak(ctx: AudioContext, intensity: number): void {
    const t = ctx.currentTime;
    // Heavy shatter burst + bass impact for Charged Guard Break!
    this.tone(ctx, t, 'sine', 165, 42, 0.24, 0.42 * intensity);
    this.noiseBurst(ctx, t, 0.22, 4600, 'highpass', 0.34 * intensity, 1600);
    this.tone(ctx, t, 'triangle', 1760, 820, 0.12, 0.2 * intensity);
    this.tone(ctx, t + 0.03, 'sine', 2480, 1240, 0.1, 0.15 * intensity);
  }

  private playClash(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'triangle', 920, 640, 0.12, 0.22);
    this.tone(ctx, t, 'triangle', 1180, 810, 0.12, 0.18);
    this.noiseBurst(ctx, t, 0.07, 3600, 'bandpass', 0.24, 1600);
  }

  private playChargeHit(ctx: AudioContext, intensity: number): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 180, 34, 0.28, 0.44 * intensity);
    this.tone(ctx, t, 'triangle', 320, 90, 0.18, 0.28 * intensity);
    this.noiseBurst(ctx, t, 0.22, 2200, 'lowpass', 0.34 * intensity, 260);
  }

  private playCrateBreak(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.07, 1500, 'bandpass', 0.28, 480);
    this.noiseBurst(ctx, t + 0.04, 0.09, 2100, 'bandpass', 0.22, 620);
    this.tone(ctx, t, 'triangle', 220, 90, 0.1, 0.2);
  }

  private playCannon(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 115, 28, 0.42, 0.48);
    this.noiseBurst(ctx, t, 0.38, 920, 'lowpass', 0.4, 120);
  }

  private playJumpPad(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tonePitchCurve(
      ctx,
      t,
      'sine',
      [
        [0, 240],
        [0.05, 520],
        [0.11, 360],
        [0.18, 980],
      ],
      0.22,
      0.26
    );
  }

  private playChaosEvent(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const notes = [440, 587.33, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.tone(ctx, t + idx * 0.055, 'triangle', f, f * 1.05, 0.14, 0.19);
    });
  }

  private playPhotoSnap(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.028, 3200, 'highpass', 0.26);
    this.noiseBurst(ctx, t + 0.045, 0.032, 2600, 'highpass', 0.2);
    this.tone(ctx, t + 0.06, 'sine', 1567.98, 2093.0, 0.16, 0.14);
  }

  private getAnimalPitchScale(animal?: AnimalId): number {
    if (!animal) return 1.0;
    switch (normalizeAnimalId(animal)) {
      case 'otter':
        return 1.38;
      case 'corgi':
        return 1.08;
      case 'husky':
        return 1.04;
      case 'golden':
        return 0.98;
      case 'croc':
      case 'dino':
        return 0.72;
      default:
        return 1.0;
    }
  }

  private playFallScream(ctx: AudioContext, animal: AnimalId | undefined, intensity: number): void {
    const now = performance.now();
    if (now - this.lastScreamMs < 240) return;
    this.lastScreamMs = now;

    const t = ctx.currentTime;
    const scale = this.getAnimalPitchScale(animal);
    const dur = 0.56;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640 * scale, t);
    osc.frequency.linearRampToValueAtTime(840 * scale, t + 0.07);
    osc.frequency.linearRampToValueAtTime(690 * scale, t + 0.2);
    osc.frequency.exponentialRampToValueAtTime(Math.max(120, 220 * scale), t + dur);

    filter.type = 'bandpass';
    filter.Q.setValueAtTime(3.1, t);
    filter.frequency.setValueAtTime(1450 * scale, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(360, 620 * scale), t + dur);

    const vol = Math.min(0.26, 0.19 * Math.max(0.7, intensity));
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.045);
    g.gain.setValueAtTime(vol * 0.85, t + 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(filter);
    filter.connect(g);
    if (this.sfxGain) g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);

    this.tone(ctx, t + 0.01, 'sine', 920 * scale, 260 * scale, dur * 0.9, vol * 0.36);
  }

  private playSelfBonk(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'triangle', 480, 190, 0.11, 0.28);
    this.tone(ctx, t + 0.09, 'sine', 640, 260, 0.16, 0.22);
    this.noiseBurst(ctx, t, 0.05, 1600, 'bandpass', 0.2);
  }

  private playDisarm(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.08, 2800, 'highpass', 0.24, 1500);
    this.tone(ctx, t, 'triangle', 840, 1380, 0.11, 0.2);
    this.tone(ctx, t + 0.06, 'sine', 1120, 620, 0.14, 0.16);
  }

  private playGust(ctx: AudioContext, intensity: number): void {
    const now = performance.now();
    if (now - this.lastGustMs < 85) return;
    this.lastGustMs = now;
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.14, 1750, 'bandpass', 0.2 * intensity, 680);
  }

  private playFogCough(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.055, 1100, 'bandpass', 0.22, 520);
    this.noiseBurst(ctx, t + 0.085, 0.07, 980, 'bandpass', 0.2, 460);
    this.tone(ctx, t, 'sawtooth', 260, 150, 0.06, 0.12);
    this.tone(ctx, t + 0.085, 'sawtooth', 230, 135, 0.07, 0.11);
  }

  private playCandyScore(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const arp = [587.33, 739.99, 880, 1174.66, 1479.98];
    arp.forEach((f, idx) => {
      this.tone(ctx, t + idx * 0.05, 'triangle', f, f * 1.03, 0.18, 0.22);
    });
    this.noiseBurst(ctx, t + 0.04, 0.16, 2600, 'highpass', 0.14);
  }

  private playBlackholePull(ctx: AudioContext, intensity: number): void {
    const now = performance.now();
    if (now - this.lastBlackholePullMs < 550) return;
    this.lastBlackholePullMs = now;
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 160, 48, 0.42, 0.28 * intensity);
    this.tone(ctx, t + 0.03, 'triangle', 420, 120, 0.38, 0.14 * intensity);
    this.noiseBurst(ctx, t, 0.36, 780, 'bandpass', 0.2 * intensity, 220);
  }

  private playExhausted(ctx: AudioContext): void {
    const now = performance.now();
    if (now - this.lastExhaustedMs < 700) return;
    this.lastExhaustedMs = now;
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.18, 900, 'bandpass', 0.18, 320);
    this.tone(ctx, t, 'sine', 340, 140, 0.22, 0.16);
  }

  private playSwimSplash(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.22, 1600, 'bandpass', 0.22, 520);
    this.tone(ctx, t + 0.03, 'sine', 380, 740, 0.08, 0.12);
    this.tone(ctx, t + 0.09, 'sine', 520, 960, 0.07, 0.1);
  }

  private playMapVoteWin(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.tone(ctx, t + idx * 0.06, 'triangle', f, f, 0.2, 0.22);
    });
  }

  private playUltimate(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 110, 42, 0.42, 0.36);
    this.tone(ctx, t + 0.02, 'sawtooth', 240, 880, 0.32, 0.16);
    this.noiseBurst(ctx, t, 0.28, 320, 'bandpass', 0.26, 2400);
    this.tone(ctx, t + 0.1, 'triangle', 523.25, 1046.5, 0.34, 0.18);
  }

  private playBossHit(ctx: AudioContext, intensity: number): void {
    const now = performance.now();
    if (now - this.lastBossHitMs < 85) return;
    this.lastBossHitMs = now;
    const t = ctx.currentTime;
    this.tone(ctx, t, 'triangle', 145, 52, 0.16, 0.26 * intensity);
    this.noiseBurst(ctx, t, 0.08, 760, 'lowpass', 0.22 * intensity, 180);
  }

  private playBossPhase(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.formantNote(ctx, t, 'sawtooth', 96, 62, 160, 520, 0.65, 0.32);
    this.noiseBurst(ctx, t + 0.03, 0.55, 640, 'bandpass', 0.26, 140);
    this.playTrailerBoom();
  }

  private playBossDefeat(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const notes = [392.0, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.tone(ctx, t + idx * 0.08, 'triangle', f, f * 1.01, 0.42, 0.22);
    });
    this.playFirework();
  }

  private playRevive(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const chord = [440, 554.37, 659.25, 880];
    chord.forEach((f, idx) => {
      this.tone(ctx, t + idx * 0.055, 'sine', f, f * 1.02, 0.28, 0.16);
    });
  }

  private playTileBreak(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.22, 520, 'lowpass', 0.3, 120);
    this.tone(ctx, t, 'triangle', 140, 48, 0.18, 0.24);
    this.noiseBurst(ctx, t + 0.06, 0.14, 1400, 'bandpass', 0.14, 380);
  }

  private playGlassBreak(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 0.18, 4800, 'highpass', 0.32, 1800);
    this.tone(ctx, t, 'triangle', 1950, 1120, 0.09, 0.16);
    this.tone(ctx, t + 0.03, 'sine', 2740, 1680, 0.08, 0.12);
    this.tone(ctx, t + 0.06, 'triangle', 3220, 2100, 0.07, 0.1);
  }

  private playRaceCheckpoint(ctx: AudioContext): void {
    const t = ctx.currentTime;
    this.tone(ctx, t, 'triangle', 659.25, 659.25, 0.11, 0.18);
    this.tone(ctx, t + 0.065, 'triangle', 987.77, 987.77, 0.18, 0.2);
  }

  private playRaceFinish(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    fanfare.forEach((f, idx) => {
      this.tone(ctx, t + idx * 0.07, 'triangle', f, f, 0.34, 0.22);
    });
    this.playFirework();
  }

  private playPlazaGacha(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const sparkles = [784, 988, 1175, 1568];
    sparkles.forEach((f, idx) => {
      this.tone(ctx, t + idx * 0.055, 'sine', f, f * 1.03, 0.2, 0.17);
    });
  }

  private syncAmbient(): void {
    const shouldPlay =
      !this.disposed &&
      !this.muted &&
      this.currentAmbientMap !== null &&
      this.ctx !== null &&
      this.masterGain !== null &&
      this.ctx.state === 'running';

    if (!shouldPlay) {
      this.stopAmbient();
      return;
    }

    const map = this.currentAmbientMap!;
    if (this.activeAmbientMap === map && this.ambientStop !== null) {
      return;
    }

    this.stopAmbient();
    this.startAmbient(this.ctx!, this.masterGain!, map);
  }

  private stopAmbient(): void {
    if (this.ambientStop) {
      this.ambientStop();
      this.ambientStop = null;
    }
    this.activeAmbientMap = null;
  }

  private startAmbient(ctx: AudioContext, dest: AudioNode, map: MapId): void {
    if (!this.noiseBuffer) return;

    const t = ctx.currentTime;
    const ambGain = ctx.createGain();
    ambGain.gain.setValueAtTime(0.0001, t);
    ambGain.gain.linearRampToValueAtTime(1, t + 0.4);
    ambGain.connect(dest);

    const stoppables: Array<AudioScheduledSourceNode> = [];
    const nodes: AudioNode[] = [ambGain];

    const addNoiseLoop = (
      filterType: BiquadFilterType,
      freq: number,
      q: number,
      gainVal: number,
      lfoHz?: number,
      lfoDepth?: number
    ): GainNode => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, t);
      filter.Q.setValueAtTime(q, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(gainVal, t);

      src.connect(filter);
      filter.connect(g);
      g.connect(ambGain);
      src.start(t);

      if (lfoHz && lfoDepth) {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.setValueAtTime(lfoHz, t);
        lfoGain.gain.setValueAtTime(lfoDepth, t);
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start(t);
        stoppables.push(lfo);
        nodes.push(lfo, lfoGain);
      }

      stoppables.push(src);
      nodes.push(src, filter, g);
      return g;
    };

    const addDrone = (
      type: OscillatorType,
      freq: number,
      gainVal: number,
      lpFreq?: number
    ): void => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gainVal, t);
      if (lpFreq) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(lpFreq, t);
        osc.connect(lp);
        lp.connect(g);
        nodes.push(lp);
      } else {
        osc.connect(g);
      }
      g.connect(ambGain);
      osc.start(t);
      stoppables.push(osc);
      nodes.push(osc, g);
    };

    switch (map) {
      case 'submarine': {
        addNoiseLoop('lowpass', 420, 0.9, 0.05, 0.18, 170);
        addDrone('sine', 72, 0.015);
        break;
      }
      case 'iceberg': {
        addNoiseLoop('bandpass', 720, 2.4, 0.042, 0.25, 250);
        addDrone('sine', 1320, 0.004);
        break;
      }
      case 'skywing': {
        addNoiseLoop('bandpass', 460, 1.1, 0.045, 0.2, 120);
        addDrone('triangle', 88, 0.015, 210);
        break;
      }
      case 'train': {
        const chugGain = addNoiseLoop('lowpass', 240, 1.2, 0.048);
        const chugLfo = ctx.createOscillator();
        const chugDepth = ctx.createGain();
        chugLfo.type = 'sine';
        chugLfo.frequency.setValueAtTime(4.4, t);
        chugDepth.gain.setValueAtTime(0.022, t);
        chugLfo.connect(chugDepth);
        chugDepth.connect(chugGain.gain);
        chugLfo.start(t);
        stoppables.push(chugLfo);
        nodes.push(chugLfo, chugDepth);
        break;
      }
      case 'volcano': {
        addNoiseLoop('lowpass', 260, 2.2, 0.05, 0.7, 90);
        addDrone('sawtooth', 54, 0.024, 115);
        break;
      }
      case 'stadium': {
        addNoiseLoop('bandpass', 540, 1.3, 0.032, 0.22, 130);
        addNoiseLoop('bandpass', 1150, 1.3, 0.022, 0.16, 180);
        break;
      }
      case 'hotpot': {
        addNoiseLoop('lowpass', 480, 1.8, 0.045, 1.4, 150);
        addNoiseLoop('bandpass', 2400, 1.5, 0.012, 0.8, 320);
        addDrone('sine', 68, 0.012);
        break;
      }
      case 'pirate': {
        addNoiseLoop('lowpass', 380, 0.9, 0.048, 0.16, 140);
        addNoiseLoop('bandpass', 620, 1.4, 0.022, 0.24, 160);
        addDrone('triangle', 84, 0.01, 180);
        break;
      }
      case 'blackhole': {
        addNoiseLoop('bandpass', 310, 1.9, 0.04, 0.12, 130);
        addDrone('sine', 48, 0.022);
        addDrone('triangle', 96, 0.01, 160);
        break;
      }
      case 'candy_factory': {
        addNoiseLoop('lowpass', 260, 1.4, 0.04, 2.2, 95);
        addNoiseLoop('bandpass', 1650, 1.6, 0.012, 0.45, 280);
        break;
      }
      case 'ice_rink': {
        addNoiseLoop('bandpass', 420, 1.6, 0.026, 0.18, 90);
        addDrone('sine', 1180, 0.003);
        break;
      }
      case 'gauntlet': {
        addNoiseLoop('bandpass', 560, 1.1, 0.036, 0.26, 150);
        addDrone('triangle', 92, 0.012, 190);
        break;
      }
      case 'sky_tower': {
        addNoiseLoop('bandpass', 720, 2.0, 0.038, 0.22, 220);
        addDrone('sine', 1240, 0.003);
        break;
      }
      case 'plaza': {
        addNoiseLoop('lowpass', 480, 0.9, 0.028, 0.18, 110);
        addDrone('triangle', 130.8, 0.007, 260);
        break;
      }
      case 'north_pole': {
        addNoiseLoop('bandpass', 640, 2.1, 0.038, 0.24, 210);
        addDrone('sine', 130.81, 0.006);
        addDrone('sine', 1568, 0.002);
        break;
      }
      case 'studio': {
        addNoiseLoop('lowpass', 360, 0.8, 0.022, 0.14, 90);
        addDrone('triangle', 110, 0.008, 280);
        addDrone('sine', 220, 0.004);
        break;
      }
      case 'custom': {
        addNoiseLoop('bandpass', 510, 1.2, 0.028, 0.2, 120);
        addDrone('sine', 82, 0.009);
        break;
      }
    }

    this.activeAmbientMap = map;
    this.ambientStop = () => {
      for (const s of stoppables) {
        try {
          s.stop();
        } catch {
          // Ignore already stopped source
        }
      }
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      }
    };
  }

  private formantNote(
    ctx: AudioContext,
    t: number,
    type: OscillatorType,
    f0: number,
    fPeak: number,
    fEnd: number,
    filterFreq: number,
    dur: number,
    vol: number
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.linearRampToValueAtTime(fPeak, t + dur * 0.35);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), t + dur);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(3, t);
    filter.frequency.setValueAtTime(filterFreq, t);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(filter);
    filter.connect(g);
    const dest = this.getSfxDest();
    if (dest) g.connect(dest);

    this.trackPreviewSource(osc);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private tone(
    ctx: AudioContext,
    t: number,
    type: OscillatorType,
    fStart: number,
    fEnd: number,
    dur: number,
    vol: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, fStart), t);
    if (Math.abs(fEnd - fStart) > 0.5) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t + dur);
    }

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(g);
    const dest = this.getSfxDest();
    if (dest) g.connect(dest);

    this.trackPreviewSource(osc);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private tonePitchCurve(
    ctx: AudioContext,
    t: number,
    type: OscillatorType,
    points: Array<[number, number]>,
    dur: number,
    vol: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    for (let i = 0; i < points.length; i++) {
      const [offset, freq] = points[i];
      if (i === 0) {
        osc.frequency.setValueAtTime(freq, t + offset);
      } else {
        osc.frequency.linearRampToValueAtTime(freq, t + offset);
      }
    }

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(g);
    const dest = this.getSfxDest();
    if (dest) g.connect(dest);

    this.trackPreviewSource(osc);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noiseBurst(
    ctx: AudioContext,
    t: number,
    dur: number,
    filterFreqStart: number,
    filterType: BiquadFilterType,
    vol: number,
    filterFreqEnd?: number
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(filterType === 'bandpass' ? 1.8 : 0.8, t);
    filter.frequency.setValueAtTime(filterFreqStart, t);
    if (filterFreqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterFreqEnd), t + dur);
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(filter);
    filter.connect(g);
    const dest = this.getSfxDest();
    if (dest) g.connect(dest);

    this.trackPreviewSource(src);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 2.0);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private scheduleVoiceDelayed(animal: AnimalId, delayMs: number): void {
    if (this.disposed) return;
    const tid = window.setTimeout(() => {
      this.pendingTimers.delete(tid);
      if (!this.disposed) {
        this.playAnimalVoice(animal);
      }
    }, delayMs);
    this.pendingTimers.add(tid);
  }

  private rememberEvent(id: string): void {
    this.seenEventIds.add(id);
    this.seenEventOrder.push(id);
    if (this.seenEventOrder.length > 300) {
      const oldest = this.seenEventOrder.shift();
      if (oldest) this.seenEventIds.delete(oldest);
    }
  }
}
