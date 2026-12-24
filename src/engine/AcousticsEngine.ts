import type { AcousticGenre, VenueAcoustics, VenueDefinition } from '../types/venue';
import type { SightlineRank } from '../data/sightlineRules';

export interface AcousticEvaluation {
  rank: SightlineRank;
  delayMs: number;
  rt60Sec: number;
  directToReverbDb: number;
  stereoPan: number; // -1 (left ear) to +1 (right ear)
  highCutHz: number;
  overhangMuffled: boolean;
  verdict: string;
}

const DEFAULT_ACOUSTICS: Record<string, VenueAcoustics> = {
  'kspo-dome': {
    rt60Sec: 2.45,
    volumeM3: 115000,
    clarityBias: 0.72,
    hasLineArrayPA: true,
    defaultGenre: 'concert',
    acousticNote: '원형 돔 PA 라인어레이 음향 · 중앙 1층 직진성 양호, 원거리 고음 감쇠',
  },
  'gocheok-dome': {
    rt60Sec: 3.75,
    volumeM3: 320000,
    clarityBias: 0.48,
    hasLineArrayPA: true,
    defaultGenre: 'concert',
    acousticNote: '초대형 야구장 돔 구조 · 4층 상단부 긴 잔향·에코(3.8초) 체감 뚜렷',
  },
  'jamsil-arena': {
    rt60Sec: 2.3,
    volumeM3: 78000,
    clarityBias: 0.68,
    hasLineArrayPA: true,
    defaultGenre: 'concert',
    acousticNote: '아담한 실내체육관 · 거리 짧아 타격감 우수, 천장 트러스 반사 존재',
  },
  'inspire-arena': {
    rt60Sec: 1.85,
    volumeM3: 98000,
    clarityBias: 0.88,
    hasLineArrayPA: true,
    defaultGenre: 'concert',
    acousticNote: '공연 전용 흡음 설계 · 불필요한 돔 울림을 억제한 선명한 콘서트 음향',
  },
  bluesquare: {
    rt60Sec: 1.25,
    volumeM3: 16500,
    clarityBias: 0.86,
    hasLineArrayPA: true,
    defaultGenre: 'musical',
    acousticNote: '대극장 뮤지컬 보컬 명료도 최적화 · 1층 15열 이후 오버행 고음 감쇠 주의',
  },
  charlotte: {
    rt60Sec: 1.15,
    volumeM3: 11200,
    clarityBias: 0.92,
    hasLineArrayPA: true,
    defaultGenre: 'musical',
    acousticNote: '짧은 잔향(1.15초)과 근접 무대로 대사·보컬 전달력이 최상급인 뮤지컬 전용극장',
  },
  'sac-concert-hall': {
    rt60Sec: 2.15,
    volumeM3: 24500,
    clarityBias: 0.96,
    hasLineArrayPA: false,
    defaultGenre: 'classical',
    acousticNote: '만석 기준 RT60 약 2.1초 빈야드 클래식 홀 · 오케스트라 자연 잔향과 블렌딩 최상',
  },
};

export function getVenueAcoustics(venue: VenueDefinition): VenueAcoustics {
  if (venue.acoustics) return venue.acoustics;
  if (DEFAULT_ACOUSTICS[venue.id]) return DEFAULT_ACOUSTICS[venue.id];
  if (venue.type === 'concert-hall') {
    return {
      rt60Sec: 2.1,
      volumeM3: 22000,
      clarityBias: 0.92,
      hasLineArrayPA: false,
      defaultGenre: 'classical',
      acousticNote: '클래식 전용 자연음향 홀 추정 프로파일',
    };
  }
  if (venue.type === 'theater') {
    return {
      rt60Sec: 1.2,
      volumeM3: 14000,
      clarityBias: 0.86,
      hasLineArrayPA: true,
      defaultGenre: 'musical',
      acousticNote: '대극장 보컬 명료도 중심 추정 프로파일',
    };
  }
  return {
    rt60Sec: 2.35,
    volumeM3: 95000,
    clarityBias: 0.72,
    hasLineArrayPA: true,
    defaultGenre: 'concert',
    acousticNote: '아레나 PA 음향 추정 프로파일',
  };
}

export function evaluateAcoustics(params: {
  venue: VenueDefinition;
  distanceM: number;
  horizontalAngleDeg: number;
  overhangBlockedPercent: number;
  isBehindStage?: boolean;
}): AcousticEvaluation {
  const ac = getVenueAcoustics(params.venue);
  const d = Math.max(2.0, params.distanceM);

  // Speed of sound ~343 m/s
  const delayMs = Math.round((d / 343) * 1000);

  // Critical distance approximation: dc = 0.057 * sqrt(V / RT60) * directivityFactor
  const directivity = ac.hasLineArrayPA ? 1.55 : 1.05;
  const criticalDistM = Math.max(
    4.5,
    0.057 * Math.sqrt(ac.volumeM3 / Math.max(0.5, ac.rt60Sec)) * directivity,
  );
  let directToReverbDb = 20 * Math.log10(criticalDistM / d);

  // Overhang under balcony attenuates high frequencies and reduces upper reflections
  const overhangMuffled = params.overhangBlockedPercent >= 8;
  let highCutHz = ac.hasLineArrayPA
    ? Math.max(4200, 16500 - d * 135)
    : Math.max(5200, 17500 - d * 190);

  if (overhangMuffled) {
    highCutHz = Math.min(highCutHz, 3400);
    directToReverbDb -= 2.2;
  }
  if (params.isBehindStage) {
    // Choir seats behind orchestra: rich brass/percussion, softer vocal/string directivity
    highCutHz = Math.min(highCutHz, 6800);
    directToReverbDb -= 1.8;
  }

  // Stereo pan: sitting audience-left (-angle) places stage center to your right (+pan)
  const rad = (params.horizontalAngleDeg * Math.PI) / 180;
  const stereoPan = Math.max(-0.72, Math.min(0.72, -Math.sin(rad) * 0.68));

  // Compute acoustic grade S~D
  const absAngle = Math.abs(params.horizontalAngleDeg);
  let score = ac.clarityBias * 100;
  if (ac.rt60Sec > 3.1) score -= (ac.rt60Sec - 3.0) * 22;
  if (d > 48) score -= (d - 48) * 0.7;
  if (d < 8 && ac.hasLineArrayPA) score -= 6; // Too close to subs / under PA array
  if (absAngle > 45) score -= (absAngle - 45) * 0.45;
  if (overhangMuffled) score -= 16;
  if (params.isBehindStage) score -= 10;

  let rank: SightlineRank = 'B';
  if (score >= 86) rank = 'S';
  else if (score >= 74) rank = 'A';
  else if (score >= 60) rank = 'B';
  else if (score >= 46) rank = 'C';
  else rank = 'D';

  const notes: string[] = [];
  if (params.isBehindStage) {
    notes.push('합창석·지휘자 정면, 금관·타악 직접감 강함');
  } else if (overhangMuffled) {
    notes.push('발코니 오버행 고음 먹먹함 주의');
  } else if (ac.rt60Sec >= 3.2 && d > 45) {
    notes.push(`대형 돔 긴 잔향·에코 체감 (${delayMs}ms 지연)`);
  } else if (!ac.hasLineArrayPA && d <= 26 && absAngle <= 25) {
    notes.push(`자연 잔향·명료도 황금 밸런스 (RT60 ${ac.rt60Sec.toFixed(1)}s)`);
  } else if (d <= 22 && absAngle <= 25) {
    notes.push('직접음 선명 · 스테레오 밸런스 최상');
  } else if (absAngle > 45) {
    notes.push('측면 좌우 음상 치우침 발생');
  } else {
    notes.push(`잔향 RT60 ${ac.rt60Sec.toFixed(1)}s · 음 도달 ${delayMs}ms`);
  }

  return {
    rank,
    delayMs,
    rt60Sec: ac.rt60Sec,
    directToReverbDb: Number(directToReverbDb.toFixed(1)),
    stereoPan: Number(stereoPan.toFixed(2)),
    highCutHz: Math.round(highCutHz),
    overhangMuffled,
    verdict: notes[0],
  };
}

/**
 * 100% license-free Web Audio API 3D Spatial Acoustics Synthesizer.
 * Procedurally synthesizes stereo hall Impulse Responses (RT60 + early reflections)
 * and 4 musical genre soundscapes so users hear realistic seat-by-seat acoustics.
 */
export class AcousticsEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private directGain: GainNode | null = null;
  private reverbGain: GainNode | null = null;
  private directFilter: BiquadFilterNode | null = null;
  private reverbFilter: BiquadFilterNode | null = null;
  private delayNode: DelayNode | null = null;
  private pannerNode: StereoPannerNode | null = null;
  private convolverNode: ConvolverNode | null = null;
  private sourceBus: GainNode | null = null;

  private isPlaying = false;
  private genre: AcousticGenre = 'concert';
  private currentRt60 = 2.0;
  private stepIndex = 0;
  private schedulerTimer: number | null = null;
  private lastEval: AcousticEvaluation | null = null;

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getGenre(): AcousticGenre {
    return this.genre;
  }

  public setGenre(genre: AcousticGenre): void {
    this.genre = genre;
    this.stepIndex = 0;
    if (this.isPlaying) {
      this.restartScheduler();
    }
  }

  public async toggle(): Promise<boolean> {
    if (this.isPlaying) {
      this.stop();
      return false;
    }
    await this.start();
    return true;
  }

  public async start(): Promise<void> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx();
      this.buildGraph();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    if (this.lastEval) {
      this.applyEvaluation(this.lastEval, true);
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(0.42, this.ctx.currentTime, 0.08);
    }
    this.isPlaying = true;
    this.restartScheduler();
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
    }
  }

  public updateSeatAcoustics(evaluation: AcousticEvaluation): void {
    this.lastEval = evaluation;
    if (!this.ctx) return;
    this.applyEvaluation(evaluation, false);
  }

  private buildGraph(): void {
    if (!this.ctx) return;
    const c = this.ctx;

    this.sourceBus = c.createGain();
    this.sourceBus.gain.value = 0.7;

    this.directFilter = c.createBiquadFilter();
    this.directFilter.type = 'lowpass';
    this.directFilter.frequency.value = 12000;
    this.directFilter.Q.value = 0.7;

    this.delayNode = c.createDelay(0.5);
    this.delayNode.delayTime.value = 0.04;

    this.pannerNode = c.createStereoPanner();
    this.pannerNode.pan.value = 0;

    this.directGain = c.createGain();
    this.directGain.gain.value = 0.75;

    this.convolverNode = c.createConvolver();
    this.convolverNode.buffer = this.generateImpulseResponse(c, this.currentRt60);

    this.reverbFilter = c.createBiquadFilter();
    this.reverbFilter.type = 'lowpass';
    this.reverbFilter.frequency.value = 5600;

    this.reverbGain = c.createGain();
    this.reverbGain.gain.value = 0.45;

    this.masterGain = c.createGain();
    this.masterGain.gain.value = 0.0001;

    // Direct path: source -> delay -> lowpass -> panner -> directGain -> master
    this.sourceBus.connect(this.delayNode);
    this.delayNode.connect(this.directFilter);
    this.directFilter.connect(this.pannerNode);
    this.pannerNode.connect(this.directGain);
    this.directGain.connect(this.masterGain);

    // Diffuse hall reverb path: source -> convolver -> reverbFilter -> reverbGain -> master
    this.sourceBus.connect(this.convolverNode);
    this.convolverNode.connect(this.reverbFilter);
    this.reverbFilter.connect(this.reverbGain);
    this.reverbGain.connect(this.masterGain);

    this.masterGain.connect(c.destination);
  }

  private generateImpulseResponse(
    ctx: AudioContext,
    rt60Sec: number,
  ): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const duration = Math.max(0.8, Math.min(4.2, rt60Sec));
    const length = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(2, length, sampleRate);
    const decayRate = 6.9 / duration; // -60 dB at rt60Sec

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      // Seeded deterministic noise for smooth hall tail
      let seed = ch === 0 ? 1234567 : 89101113;
      const nextRand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return (seed / 4294967296) * 2 - 1;
      };

      // Early reflections (wall & ceiling bounces between 15ms and 75ms)
      const earlyTaps = [0.016, 0.027, 0.041, 0.058, 0.072];
      for (let i = 0; i < earlyTaps.length; i++) {
        const idx = Math.min(length - 1, Math.floor((earlyTaps[i] + ch * 0.003) * sampleRate));
        data[idx] += (0.55 - i * 0.08) * (i % 2 === 0 ? 1 : -1);
      }

      // Exponential diffuse tail
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        const env = Math.exp(-decayRate * t);
        const fadeIn = Math.min(1, t / 0.018);
        data[i] += nextRand() * env * fadeIn * 0.38;
      }
    }
    return buffer;
  }

  private applyEvaluation(ev: AcousticEvaluation, forceIr: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (
      this.convolverNode &&
      (forceIr || Math.abs(ev.rt60Sec - this.currentRt60) > 0.25)
    ) {
      this.currentRt60 = ev.rt60Sec;
      this.convolverNode.buffer = this.generateImpulseResponse(
        this.ctx,
        this.currentRt60,
      );
    }

    // Map D/R ratio (-14dB to +10dB) cleanly into direct vs wet gain mix
    const normDR = Math.max(0, Math.min(1, (ev.directToReverbDb + 12) / 20));
    const directLevel = 0.28 + normDR * 0.72;
    const wetLevel = Math.min(1.05, 0.25 + (1 - normDR) * 0.75 + (ev.rt60Sec - 1.2) * 0.09);

    this.directGain?.gain.setTargetAtTime(directLevel, now, 0.09);
    this.reverbGain?.gain.setTargetAtTime(wetLevel, now, 0.09);
    this.directFilter?.frequency.setTargetAtTime(ev.highCutHz, now, 0.09);
    this.reverbFilter?.frequency.setTargetAtTime(
      ev.overhangMuffled ? 2600 : 5800,
      now,
      0.09,
    );
    this.delayNode?.delayTime.setTargetAtTime(
      Math.min(0.35, ev.delayMs / 1000),
      now,
      0.09,
    );
    this.pannerNode?.pan.setTargetAtTime(ev.stereoPan, now, 0.08);
  }

  private restartScheduler(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (!this.isPlaying) return;

    const intervalMs =
      this.genre === 'concert'
        ? 500
        : this.genre === 'piano'
          ? 650
          : this.genre === 'musical'
            ? 820
            : 1850;

    this.triggerPhraseStep();
    this.schedulerTimer = window.setInterval(() => {
      if (this.isPlaying) this.triggerPhraseStep();
    }, intervalMs);
  }

  private triggerPhraseStep(): void {
    if (!this.ctx || !this.sourceBus) return;
    const now = this.ctx.currentTime + 0.02;
    const step = this.stepIndex++;

    if (this.genre === 'classical') {
      // Warm orchestral string progression (C major -> Am -> Fmaj7 -> G7sus4)
      const chords = [
        [130.81, 196.0, 261.63, 329.63, 392.0],
        [110.0, 164.81, 220.0, 261.63, 329.63],
        [87.31, 174.61, 220.0, 261.63, 329.63],
        [98.0, 196.0, 246.94, 293.66, 392.0],
      ];
      const chord = chords[step % chords.length];
      for (const freq of chord) {
        this.playTone(freq, now, 1.95, 'sawtooth', 0.055, 0.35, 1900);
        this.playTone(freq * 1.003, now, 1.95, 'triangle', 0.045, 0.35, 2400);
      }
      return;
    }

    if (this.genre === 'musical') {
      // Lyrical musical theater piano + expressive vocal formant lead
      const melody = [392.0, 440.0, 493.88, 523.25, 493.88, 440.0, 392.0, 329.63];
      const bass = [130.81, 130.81, 110.0, 110.0, 174.61, 174.61, 196.0, 196.0];
      const mFreq = melody[step % melody.length];
      const bFreq = bass[step % bass.length];
      this.playTone(bFreq, now, 0.85, 'triangle', 0.14, 0.02, 1600);
      this.playTone(bFreq * 1.5, now, 0.72, 'triangle', 0.09, 0.02, 2200);
      // Warm vocal lead tone (sine + harmonic overtone)
      this.playTone(mFreq, now, 0.75, 'sine', 0.16, 0.06, 3800);
      this.playTone(mFreq * 2, now, 0.7, 'sine', 0.045, 0.08, 3200);
      return;
    }

    if (this.genre === 'piano') {
      // Crisp solo grand piano arpeggio — reveals hall RT60 tail clearly
      const notes = [261.63, 329.63, 392.0, 523.25, 493.88, 392.0, 329.63, 293.66];
      const freq = notes[step % notes.length];
      this.playTone(freq, now, 0.95, 'triangle', 0.2, 0.008, 4600);
      this.playTone(freq * 2, now, 0.45, 'sine', 0.07, 0.005, 5800);
      if (step % 4 === 0) {
        this.playTone(freq / 2, now, 1.5, 'triangle', 0.15, 0.01, 1400);
      }
      return;
    }

    // Arena Concert Band: punchy kick + sub-bass + wide synth chord
    const beat = step % 4;
    if (beat === 0 || beat === 2) {
      this.playKick(now);
    }
    if (beat === 0) {
      const roots = [110.0, 87.31, 130.81, 98.0];
      const root = roots[Math.floor(step / 4) % roots.length];
      this.playTone(root, now, 1.8, 'sawtooth', 0.12, 0.03, 900);
      this.playTone(root * 2, now, 1.6, 'sawtooth', 0.07, 0.08, 2800);
      this.playTone(root * 2.5, now, 1.6, 'triangle', 0.06, 0.08, 3200);
    }
    if (beat === 1 || beat === 3) {
      this.playSnareClick(now);
    }
  }

  private playTone(
    freq: number,
    startTime: number,
    duration: number,
    type: OscillatorType,
    peakGain: number,
    attack: number,
    filterHz: number,
  ): void {
    if (!this.ctx || !this.sourceBus) return;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(filterHz, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filt);
    filt.connect(gain);
    gain.connect(this.sourceBus);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.04);
  }

  private playKick(startTime: number): void {
    if (!this.ctx || !this.sourceBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(128, startTime);
    osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.14);

    gain.gain.setValueAtTime(0.32, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.24);

    osc.connect(gain);
    gain.connect(this.sourceBus);
    osc.start(startTime);
    osc.stop(startTime + 0.28);
  }

  private playSnareClick(startTime: number): void {
    if (!this.ctx || !this.sourceBus) return;
    const len = Math.floor(this.ctx.sampleRate * 0.09);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.26));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1850, startTime);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, startTime);

    src.connect(filt);
    filt.connect(gain);
    gain.connect(this.sourceBus);
    src.start(startTime);
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
