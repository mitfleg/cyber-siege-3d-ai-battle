// Процедурный звуковой движок на чистом WebAudio API с поддержкой питч-замедления Bullet-Time

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.slowMoFilter = null;
    this.compressor = null;
    this.noiseBuffer = null;
    this.enabled = true;
    this.timeScale = 1.0;
    this.cooldowns = new Map();
    this.activeNoises = new Set();
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    // Глобальный динамический фильтр времени (при Bullet-Time мягко приглушает ВЧ как в кино)
    this.slowMoFilter = this.ctx.createBiquadFilter();
    this.slowMoFilter.type = 'lowpass';
    this.slowMoFilter.frequency.setValueAtTime(20000, this.ctx.currentTime);
    this.slowMoFilter.Q.setValueAtTime(0.85, this.ctx.currentTime);

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
    this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
    this.compressor.ratio.setValueAtTime(8, this.ctx.currentTime);
    this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
    this.compressor.release.setValueAtTime(0.2, this.ctx.currentTime);

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.enabled ? 0.78 : 0.0001, this.ctx.currentTime);

    this.slowMoFilter.connect(this.compressor);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // 2 секунды смешанного белого/розового шума
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      const pink = (b0 + b1 + b2 + white * 0.1848) * 0.18;
      data[i] = white * 0.55 + pink * 0.45;
    }
  }

  // Плавное изменение питча/тона звука при активации Bullet-Time Slow-Mo
  setTimeScale(scale) {
    const clamped = Math.max(0.18, Math.min(1.0, scale));
    if (Math.abs(clamped - this.timeScale) < 0.01) return;
    this.timeScale = clamped;

    if (!this.ctx || !this.slowMoFilter) return;
    const now = this.ctx.currentTime;
    const pitchRate = this._pitchMul();

    // Сдвигаем срез фильтра вниз при замедлении времени и обратно к 20 кГц при 1.0x
    const targetCutoff = clamped < 0.92 ? 1500 + Math.pow(clamped, 1.5) * 16500 : 20000;
    this.slowMoFilter.frequency.setTargetAtTime(targetCutoff, now, 0.04);

    // Замедляем скорость воспроизведения уже звучащих шумовых хвостов взрывов
    for (const src of this.activeNoises) {
      try {
        src.playbackRate.setTargetAtTime(pitchRate, now, 0.03);
      } catch (_) {
        this.activeNoises.delete(src);
      }
    }
  }

  _pitchMul() {
    // При 0.22x тон опускается до ~0.58x (глубокий кинематографичный бас взрыва)
    return 0.46 + 0.54 * this.timeScale;
  }

  _durMul() {
    // При 0.22x хвост взрыва растягивается в ~1.65 раза
    return 1 / (0.48 + 0.52 * this.timeScale);
  }

  _outNode() {
    return this.slowMoFilter || this.compressor;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.enabled ? 0.78 : 0.0001, now, 0.025);
    }
  }

  toggle() {
    this.init();
    this.setEnabled(!this.enabled);
    if (this.enabled) {
      this.playUiClick(740);
    }
    return this.enabled;
  }

  _canPlay(key, minGapMs) {
    if (!this.enabled) return false;
    this.init();
    if (!this.ctx) return false;
    const nowMs = performance.now();
    const prev = this.cooldowns.get(key) || 0;
    if (nowMs - prev < minGapMs) return false;
    this.cooldowns.set(key, nowMs);
    return true;
  }

  _createNoiseSource() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.loopStart = Math.random() * 0.6;
    src.loopEnd = 1.8;
    src.playbackRate.setValueAtTime(this._pitchMul(), this.ctx.currentTime);
    this.activeNoises.add(src);
    src.onended = () => {
      this.activeNoises.delete(src);
    };
    return src;
  }

  _makeSaturationCurve(amount = 24) {
    const n = 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  playUiClick(freq = 620) {
    if (!this._canPlay('ui', 25)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.35, t + 0.055);

    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  // Вход и выход из режима Bullet-Time Slow-Mo
  playSlowMoEnter() {
    if (!this._canPlay('slowIn', 140)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.28);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.34);
  }

  playSlowMoExit() {
    if (!this._canPlay('slowOut', 140)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(75, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.18);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  // Залп осадного орудия игрока
  playCannonFire(weaponType = 'kinetic', powerRatio = 0.8) {
    if (!this._canPlay('fire', 50)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const dm = this._durMul();
    const p = (0.7 + powerRatio * 0.45) * pm;

    const bodyOsc = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    bodyOsc.type = weaponType === 'grav' ? 'sawtooth' : 'sine';
    const startFreq = weaponType === 'kinetic' ? 190 * p : weaponType === 'cluster' ? 155 * p : 130 * p;
    bodyOsc.frequency.setValueAtTime(Math.max(40, startFreq), t);
    bodyOsc.frequency.exponentialRampToValueAtTime(Math.max(22, 34 * pm), t + 0.34 * dm);

    bodyGain.gain.setValueAtTime(0.58, t);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.38 * dm);

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(900 * pm, t);
    lowpass.frequency.exponentialRampToValueAtTime(120 * pm, t + 0.35 * dm);

    bodyOsc.connect(lowpass);
    lowpass.connect(bodyGain);
    bodyGain.connect(this._outNode());
    bodyOsc.start(t);
    bodyOsc.stop(t + 0.4 * dm);

    const snapOsc = this.ctx.createOscillator();
    const snapGain = this.ctx.createGain();
    snapOsc.type = 'square';
    snapOsc.frequency.setValueAtTime((weaponType === 'grav' ? 780 : 1280) * pm, t);
    snapOsc.frequency.exponentialRampToValueAtTime((weaponType === 'grav' ? 240 : 180) * pm, t + 0.08 * dm);
    snapGain.gain.setValueAtTime(0.18, t);
    snapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09 * dm);

    snapOsc.connect(snapGain);
    snapGain.connect(this._outNode());
    snapOsc.start(t);
    snapOsc.stop(t + 0.1 * dm);

    const noise = this._createNoiseSource();
    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.setValueAtTime(650 * p, t);
    nFilter.frequency.exponentialRampToValueAtTime(150 * pm, t + 0.32 * dm);
    nFilter.Q.setValueAtTime(0.9, t);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.42, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.34 * dm);

    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this._outNode());
    noise.start(t);
    noise.stop(t + 0.36 * dm);
  }

  // Разделение кассетного снаряда в воздухе (×3)
  playClusterSplit() {
    if (!this._canPlay('split', 40)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const dm = this._durMul();

    for (let i = 0; i < 3; i++) {
      const offset = i * 0.032 * dm;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime((920 + i * 210) * pm, t + offset);
      osc.frequency.exponentialRampToValueAtTime((280 + i * 50) * pm, t + offset + 0.085 * dm);

      gain.gain.setValueAtTime(0.2, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.095 * dm);

      osc.connect(gain);
      gain.connect(this._outNode());
      osc.start(t + offset);
      osc.stop(t + offset + 0.11 * dm);
    }

    const noise = this._createNoiseSource();
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1800 * pm, t);
    hp.Q.setValueAtTime(1.4, t);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.28, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16 * dm);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(this._outNode());
    noise.start(t);
    noise.stop(t + 0.18 * dm);
  }

  // Гул гравитационной воронки
  playGravVortexStart(duration = 1.2) {
    if (!this._canPlay('vortex', 80)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const dur = duration * this._durMul();

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(48 * pm, t);
    osc1.frequency.exponentialRampToValueAtTime(145 * pm, t + dur);

    osc2.frequency.setValueAtTime(72 * pm, t);
    osc2.frequency.exponentialRampToValueAtTime(218 * pm, t + dur);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(9 * pm, t);
    lfo.frequency.linearRampToValueAtTime(22 * pm, t + dur);
    lfoGain.gain.setValueAtTime(180 * pm, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240 * pm, t);
    filter.frequency.exponentialRampToValueAtTime(980 * pm, t + dur);
    filter.Q.setValueAtTime(5.5, t);

    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    gain.gain.setValueAtTime(0.01, t);
    gain.gain.linearRampToValueAtTime(0.36, t + 0.16);
    gain.gain.linearRampToValueAtTime(0.45, t + dur - 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.05);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this._outNode());

    osc1.start(t);
    osc2.start(t);
    lfo.start(t);
    osc1.stop(t + dur + 0.06);
    osc2.stop(t + dur + 0.06);
    lfo.stop(t + dur + 0.06);
  }

  playGravDetonate() {
    if (!this._canPlay('gravBoom', 40)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const dm = this._durMul();

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160 * pm, t);
    sub.frequency.exponentialRampToValueAtTime(Math.max(20, 28 * pm), t + 0.55 * dm);

    subGain.gain.setValueAtTime(0.68, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.6 * dm);

    sub.connect(subGain);
    subGain.connect(this._outNode());
    sub.start(t);
    sub.stop(t + 0.62 * dm);

    const sweep = this.ctx.createOscillator();
    const sweepGain = this.ctx.createGain();
    sweep.type = 'triangle';
    sweep.frequency.setValueAtTime(520 * pm, t);
    sweep.frequency.exponentialRampToValueAtTime(65 * pm, t + 0.32 * dm);
    sweepGain.gain.setValueAtTime(0.28, t);
    sweepGain.gain.exponentialRampToValueAtTime(0.001, t + 0.35 * dm);

    sweep.connect(sweepGain);
    sweepGain.connect(this._outNode());
    sweep.start(t);
    sweep.stop(t + 0.36 * dm);

    const noise = this._createNoiseSource();
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400 * pm, t);
    lp.frequency.exponentialRampToValueAtTime(140 * pm, t + 0.52 * dm);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.45, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.55 * dm);

    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(this._outNode());
    noise.start(t);
    noise.stop(t + 0.58 * dm);
  }

  // Звон неонового стекла
  playGlassShatter(intensity = 1.0) {
    if (!this._canPlay('glass', 32)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const dm = this._durMul();
    const vol = Math.min(1, Math.max(0.25, intensity));

    const partials = [1880, 2640, 3490, 4720, 5860];
    partials.forEach((baseFreq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const delay = (idx * 0.011 + Math.random() * 0.018) * dm;
      const freq = baseFreq * (0.94 + Math.random() * 0.14) * pm;

      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t + delay);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.84, t + delay + 0.22 * dm);

      gain.gain.setValueAtTime(0.11 * vol, t + delay);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + delay + (0.16 + Math.random() * 0.1) * dm);

      osc.connect(gain);
      gain.connect(this._outNode());
      osc.start(t + delay);
      osc.stop(t + delay + 0.28 * dm);
    });

    const noise = this._createNoiseSource();
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2600 * pm, t);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.22 * vol, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14 * dm);

    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(this._outNode());
    noise.start(t);
    noise.stop(t + 0.16 * dm);
  }

  playConcreteImpact(intensity = 0.7) {
    if (!this._canPlay('concrete', 42)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const dm = this._durMul();
    const vol = Math.min(1, Math.max(0.15, intensity));

    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime((92 + Math.random() * 24) * pm, t);
    thud.frequency.exponentialRampToValueAtTime(Math.max(22, 32 * pm), t + 0.22 * dm);

    thudGain.gain.setValueAtTime(0.34 * vol, t);
    thudGain.gain.exponentialRampToValueAtTime(0.001, t + 0.25 * dm);

    thud.connect(thudGain);
    thudGain.connect(this._outNode());
    thud.start(t);
    thud.stop(t + 0.27 * dm);

    const noise = this._createNoiseSource();
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime((540 + vol * 360) * pm, t);
    lp.frequency.exponentialRampToValueAtTime(110 * pm, t + 0.24 * dm);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.3 * vol, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.26 * dm);

    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(this._outNode());
    noise.start(t);
    noise.stop(t + 0.28 * dm);
  }

  playMetalImpact(intensity = 0.7) {
    if (!this._canPlay('metal', 48)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const dm = this._durMul();
    const vol = Math.min(1, Math.max(0.18, intensity));

    const freqs = [245, 392, 668];
    freqs.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * (0.97 + Math.random() * 0.06) * pm, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.92 * pm, t + 0.28 * dm);
      g.gain.setValueAtTime((0.14 / (i + 1)) * vol, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.26 * dm);
      osc.connect(g);
      g.connect(this._outNode());
      osc.start(t);
      osc.stop(t + 0.3 * dm);
    });
  }

  playClusterExplosion() {
    if (!this._canPlay('subBoom', 28)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const dm = this._durMul();

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135 * pm, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(22, 32 * pm), t + 0.38 * dm);
    g.gain.setValueAtTime(0.48, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.42 * dm);
    osc.connect(g);
    g.connect(this._outNode());
    osc.start(t);
    osc.stop(t + 0.44 * dm);

    const noise = this._createNoiseSource();
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1150 * pm, t);
    lp.frequency.exponentialRampToValueAtTime(130 * pm, t + 0.4 * dm);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.38, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.42 * dm);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(this._outNode());
    noise.start(t);
    noise.stop(t + 0.45 * dm);
  }

  // Плотный басовый взрыв красного ядра-реактора (с учётом питч-замедления Slow-Mo)
  playReactorExplosion(chainStep = 0) {
    if (!this._canPlay('reactor', 35)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const dm = this._durMul();
    const pitchBoost = (1 + Math.min(chainStep, 4) * 0.05) * pm;

    const sub = this.ctx.createOscillator();
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._makeSaturationCurve(22);
    const subFilter = this.ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(220 * pm, t);
    subFilter.frequency.exponentialRampToValueAtTime(Math.max(36, 58 * pm), t + 0.95 * dm);

    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98 * pitchBoost, t);
    sub.frequency.exponentialRampToValueAtTime(Math.max(19, 23 * pm), t + 0.95 * dm);

    subGain.gain.setValueAtTime(0.85, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 1.05 * dm);

    sub.connect(shaper);
    shaper.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(this._outNode());
    sub.start(t);
    sub.stop(t + 1.08 * dm);

    const plasma = this.ctx.createOscillator();
    const plasmaGain = this.ctx.createGain();
    plasma.type = 'sawtooth';
    plasma.frequency.setValueAtTime(420 * pitchBoost, t);
    plasma.frequency.exponentialRampToValueAtTime(Math.max(35, 52 * pm), t + 0.48 * dm);
    plasmaGain.gain.setValueAtTime(0.24, t);
    plasmaGain.gain.exponentialRampToValueAtTime(0.001, t + 0.5 * dm);
    plasma.connect(plasmaGain);
    plasmaGain.connect(this._outNode());
    plasma.start(t);
    plasma.stop(t + 0.52 * dm);

    const noise = this._createNoiseSource();
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200 * pm, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(60, 95 * pm), t + 1.15 * dm);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.66, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 1.2 * dm);

    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(this._outNode());
    noise.start(t);
    noise.stop(t + 1.24 * dm);
  }

  // Нарастающий лазерный телеграф наведения Босса «Страж-Турель»
  playBossTelegraphCharge(duration = 1.45) {
    if (!this._canPlay('bossCharge', 150)) return;
    const t = this.ctx.currentTime;
    const dur = duration * this._durMul();
    const pm = this._pitchMul();

    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210 * pm, t);
    osc.frequency.exponentialRampToValueAtTime(1120 * pm, t + dur);

    lfo.type = 'square';
    lfo.frequency.setValueAtTime(8, t);
    lfo.frequency.linearRampToValueAtTime(26, t + dur);
    lfoGain.gain.setValueAtTime(0.08, t);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(480 * pm, t);
    bp.frequency.exponentialRampToValueAtTime(1600 * pm, t + dur);
    bp.Q.setValueAtTime(2.8, t);

    gain.gain.setValueAtTime(0.01, t);
    gain.gain.linearRampToValueAtTime(0.22, t + dur * 0.75);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.04);

    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    osc.connect(bp);
    bp.connect(gain);
    gain.connect(this._outNode());

    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
  }

  // Ответный плазменный залп Босса
  playBossFire() {
    if (!this._canPlay('bossFire', 80)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const dm = this._durMul();

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640 * pm, t);
    osc.frequency.exponentialRampToValueAtTime(48 * pm, t + 0.34 * dm);

    gain.gain.setValueAtTime(0.46, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36 * dm);

    osc.connect(gain);
    gain.connect(this._outNode());
    osc.start(t);
    osc.stop(t + 0.38 * dm);

    const noise = this._createNoiseSource();
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920 * pm, t);
    bp.Q.setValueAtTime(1.2, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.32, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.28 * dm);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this._outNode());
    noise.start(t);
    noise.stop(t + 0.3 * dm);
  }

  // Отражение части урона энергетическим щитом Босса
  playShieldAbsorb() {
    if (!this._canPlay('shieldHit', 55)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880 * pm, t);
    osc.frequency.exponentialRampToValueAtTime(310 * pm, t + 0.22);
    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(gain);
    gain.connect(this._outNode());
    osc.start(t);
    osc.stop(t + 0.26);
  }

  // Полное разрушение энергетического щита Босса
  playShieldBreak() {
    if (!this._canPlay('shieldBreak', 120)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    const dm = this._durMul();

    [1320, 980, 620, 180].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i < 3 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq * pm, t + i * 0.02);
      osc.frequency.exponentialRampToValueAtTime(Math.max(28, freq * 0.28 * pm), t + 0.45 * dm);
      gain.gain.setValueAtTime(0.24, t + i * 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.48 * dm);
      osc.connect(gain);
      gain.connect(this._outNode());
      osc.start(t + i * 0.02);
      osc.stop(t + 0.52 * dm);
    });
  }

  // Перехват снаряда Босса встречным выстрелом в воздухе
  playIntercept() {
    if (!this._canPlay('intercept', 60)) return;
    const t = this.ctx.currentTime;
    const pm = this._pitchMul();
    [740, 1180, 1560].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * pm, t + idx * 0.025);
      osc.frequency.exponentialRampToValueAtTime(f * 1.25 * pm, t + idx * 0.025 + 0.14);
      g.gain.setValueAtTime(0.22, t + idx * 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.025 + 0.16);
      osc.connect(g);
      g.connect(this._outNode());
      osc.start(t + idx * 0.025);
      osc.stop(t + idx * 0.025 + 0.18);
    });
  }

  // Попадание заряда Босса по орудию игрока
  playPlayerHit() {
    if (!this._canPlay('playerHit', 90)) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.36);
    g.gain.setValueAtTime(0.58, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(g);
    g.connect(this.compressor);
    osc.start(t);
    osc.stop(t + 0.42);

    // Тревожный двойной бип повреждения брони
    for (let i = 0; i < 2; i++) {
      const b = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      const st = t + 0.06 + i * 0.11;
      b.type = 'square';
      b.frequency.setValueAtTime(540 - i * 110, st);
      bg.gain.setValueAtTime(0.11, st);
      bg.gain.exponentialRampToValueAtTime(0.001, st + 0.08);
      b.connect(bg);
      bg.connect(this.compressor);
      b.start(st);
      b.stop(st + 0.09);
    }
  }

  playVictory() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];

    notes.forEach((freq, idx) => {
      const start = t + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);

      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(start);
      osc.stop(start + 0.7);
    });
  }

  playDefeat() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [392.0, 349.23, 311.13, 233.08];

    notes.forEach((freq, idx) => {
      const start = t + idx * 0.12;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(900, start);

      gain.gain.setValueAtTime(0.16, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.compressor);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  }
}
