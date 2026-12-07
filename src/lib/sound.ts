// All sound is synthesised in the browser with the Web Audio API: no audio files,
// nothing to license, ~0 bytes. Off by default; the choice is remembered.
export type SoundLook = 'paper' | 'term'

const KEY = 'rewound-sound'
let on = typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'on'
const subs = new Set<() => void>()

let ctx: AudioContext | null = null
let musicBus: GainNode
let sfxBus: GainNode
let noiseBuf: AudioBuffer
let pulse: PeriodicWave

function ac(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext()
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 4
    comp.connect(ctx.destination)
    musicBus = ctx.createGain()
    musicBus.gain.value = 0
    musicBus.connect(comp)
    sfxBus = ctx.createGain()
    sfxBus.gain.value = 0.55
    sfxBus.connect(comp)
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    // 25% pulse wave: the classic chiptune lead
    const N = 32
    const real = new Float32Array(N)
    const imag = new Float32Array(N)
    for (let n = 1; n < N; n++) real[n] = (2 * Math.sin(n * Math.PI * 0.25)) / (n * Math.PI)
    pulse = ctx.createPeriodicWave(real, imag)
  }
  if (ctx.state === 'suspended' && on) ctx.resume().catch(() => {})
  return ctx
}

// browsers keep audio locked until a tap: unlock on the first one
if (typeof window !== 'undefined') {
  const unlock = () => on && ac()
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return
    if (document.hidden) ctx.suspend()
    else if (on) ctx.resume()
  })
}

export const sound = {
  get on() {
    return on
  },
  set(v: boolean) {
    on = v
    localStorage.setItem(KEY, v ? 'on' : 'off')
    if (v) ac()
    else stopMusic()
    subs.forEach((f) => f())
  },
  subscribe(f: () => void) {
    subs.add(f)
    return () => void subs.delete(f)
  },
}

// ---------- building blocks ----------

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)

type ToneOpts = {
  type?: OscillatorType | 'pulse'
  gain?: number
  to?: number // glide target frequency
  attack?: number
  dest?: AudioNode
  lp?: number // lowpass cutoff
}
function tone(t: number, f: number, dur: number, o: ToneOpts = {}) {
  const c = ctx!
  const osc = c.createOscillator()
  if (o.type === 'pulse') osc.setPeriodicWave(pulse)
  else osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(f, t)
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur)
  const g = c.createGain()
  const a = o.attack ?? 0.004
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(o.gain ?? 0.2, t + a)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  let out: AudioNode = g
  if (o.lp) {
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = o.lp
    g.connect(lp)
    out = lp
  }
  osc.connect(g)
  out.connect(o.dest ?? sfxBus)
  osc.start(t)
  osc.stop(t + dur + 0.02)
}

type NoiseOpts = { gain?: number; filter?: BiquadFilterType; f?: number; to?: number; q?: number; dest?: AudioNode }
function noise(t: number, dur: number, o: NoiseOpts = {}) {
  const c = ctx!
  const src = c.createBufferSource()
  src.buffer = noiseBuf
  const fl = c.createBiquadFilter()
  fl.type = o.filter ?? 'highpass'
  fl.frequency.setValueAtTime(o.f ?? 6000, t)
  if (o.to) fl.frequency.exponentialRampToValueAtTime(o.to, t + dur)
  fl.Q.value = o.q ?? 0.8
  const g = c.createGain()
  g.gain.setValueAtTime(o.gain ?? 0.1, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(fl).connect(g).connect(o.dest ?? sfxBus)
  src.start(t, Math.random() * 0.5)
  src.stop(t + dur + 0.02)
}

const kick = (t: number, g: number, dest: AudioNode) => tone(t, 150, 0.32, { to: 42, gain: g, dest })

// ---------- music ----------

// terminal: 8-bit loop in A minor (Am F C G), 120 bpm, 16th-note grid
const TERM = {
  step: 60 / 120 / 4,
  chords: [
    [57, 60, 64],
    [53, 57, 60],
    [48, 52, 55],
    [55, 59, 62],
  ],
  // lead melody over 4 bars (0 = rest); plays every other time round
  lead: [
    76, 0, 0, 0, 72, 0, 74, 0, 76, 0, 0, 0, 79, 0, 76, 0,
    77, 0, 0, 0, 76, 0, 72, 0, 69, 0, 0, 0, 72, 0, 0, 0,
    72, 0, 0, 0, 74, 0, 76, 0, 79, 0, 0, 0, 76, 0, 74, 0,
    74, 0, 0, 0, 71, 0, 74, 0, 67, 0, 0, 0, 0, 0, 0, 0,
  ],
}
function termStep(n: number, t: number, d: AudioNode) {
  const s = n % 16
  const bar = Math.floor(n / 16) % 4
  const ch = TERM.chords[bar]
  const arp = [0, 1, 2, 1]
  const oct = s >= 8 ? 24 : 12
  tone(t, hz(ch[arp[s % 4]] + oct - 12), TERM.step * 0.9, { type: 'square', gain: 0.035 })
  if (s % 8 === 0 || s === 6 || s === 14) tone(t, hz(ch[0] - 24), TERM.step * (s % 8 === 0 ? 3 : 1.5), { type: 'triangle', gain: 0.22 })
  if (s === 0 || s === 8 || s === 10) kick(t, 0.32, d)
  if (s === 4 || s === 12) noise(t, 0.09, { filter: 'bandpass', f: 1900, gain: 0.12, dest: d })
  if (s % 2 === 0) noise(t, 0.025, { f: 8000, gain: 0.05, dest: d })
  const cycle = Math.floor(n / 64)
  const m = TERM.lead[n % 64]
  if (cycle % 2 === 1 && m) tone(t, hz(m), TERM.step * 3.2, { type: 'pulse', gain: 0.06, dest: d })
}

// paper: lo-fi keys loop (Fmaj7 Em7 Dm7 Cmaj7), 76 bpm, swung hats, vinyl crackle
const PAPER = {
  step: 60 / 76 / 4,
  chords: [
    [65, 69, 72, 76],
    [64, 67, 71, 74],
    [62, 65, 69, 72],
    [60, 64, 67, 71],
  ],
}
function keys(t: number, notes: number[], g: number, d: AudioNode) {
  notes.forEach((m, i) => {
    const tt = t + i * 0.018 // a little strum
    tone(tt, hz(m), 2.6, { type: 'sine', gain: g, attack: 0.02, lp: 1600, dest: d })
    tone(tt, hz(m) * 2, 0.9, { type: 'triangle', gain: g * 0.18, attack: 0.01, lp: 1600, dest: d })
  })
}
function paperStep(n: number, t: number, d: AudioNode) {
  const s = n % 16
  const ch = PAPER.chords[Math.floor(n / 16) % 4]
  const swing = s % 4 === 2 ? PAPER.step * 0.33 : 0
  if (s === 0) keys(t, ch, 0.05, d)
  if (s === 10) keys(t, ch.slice(1), 0.03, d)
  if (s === 0 || s === 7 || s === 10) tone(t, hz(ch[0] - 24), 0.6, { type: 'sine', gain: 0.24, lp: 400, dest: d })
  if (s === 0 || s === 10) kick(t, 0.38, d)
  if (s === 4 || s === 12) noise(t, 0.16, { filter: 'bandpass', f: 1400, q: 0.6, gain: 0.07, dest: d })
  if (s % 2 === 0) noise(t + swing, 0.035, { f: 7000, gain: 0.025, dest: d })
  if (Math.random() < 0.35) noise(t + Math.random() * PAPER.step, 0.004, { f: 2500, gain: 0.05, dest: d })
}

let music: { look: SoundLook; timer: number; n: number; next: number } | null = null

export function startMusic(look: SoundLook) {
  if (!on) return
  const c = ac()
  if (music?.look === look) return
  stopMusic()
  musicBus.gain.cancelScheduledValues(c.currentTime)
  musicBus.gain.setTargetAtTime(look === 'term' ? 0.5 : 0.6, c.currentTime, 0.6)
  const st = look === 'term' ? TERM.step : PAPER.step
  const fn = look === 'term' ? termStep : paperStep
  const m = { look, timer: 0, n: 0, next: c.currentTime + 0.1 }
  m.timer = window.setInterval(() => {
    while (m.next < c.currentTime + 0.2) {
      fn(m.n, m.next, musicBus)
      m.next += st
      m.n++
    }
  }, 40)
  music = m
}

export function stopMusic() {
  if (!music || !ctx) return
  clearInterval(music.timer)
  music = null
  musicBus.gain.cancelScheduledValues(ctx.currentTime)
  musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.08)
}

// ---------- effects ----------

const now = () => (on && ctx && ctx.state === 'running' ? ctx.currentTime : -1)
let lastKey = 0

export const sfx = {
  /** one keystroke while a $ command types */
  key() {
    const t = now()
    if (t < 0 || t - lastKey < 0.02) return
    lastKey = t
    noise(t, 0.018, { filter: 'bandpass', f: 2600 + Math.random() * 1600, q: 1.2, gain: 0.22 })
  },
  /** a big number lands */
  pop(look: SoundLook) {
    const t = now()
    if (t < 0) return
    if (look === 'term') {
      tone(t, 880, 0.07, { type: 'square', gain: 0.07 })
      tone(t + 0.07, 1760, 0.12, { type: 'square', gain: 0.07 })
    } else {
      tone(t, 520, 0.14, { gain: 0.25 })
      tone(t, 1560, 0.06, { gain: 0.06 })
    }
  },
  /** next slide */
  swipe(look: SoundLook) {
    const t = now()
    if (t < 0) return
    if (look === 'term') tone(t, 1200, 0.05, { type: 'square', gain: 0.035, to: 600 })
    else noise(t, 0.2, { filter: 'bandpass', f: 900, to: 4000, q: 0.9, gain: 0.12 })
  },
  /** rubber stamp (paper) or a little level-up jingle (terminal) */
  stamp(look: SoundLook) {
    const t = now()
    if (t < 0) return
    if (look === 'paper') {
      tone(t, 140, 0.28, { to: 45, gain: 0.7 })
      noise(t, 0.12, { filter: 'lowpass', f: 1200, gain: 0.5 })
    } else {
      ;[72, 76, 79, 84].forEach((m, i) => tone(t + i * 0.07, hz(m), i === 3 ? 0.3 : 0.08, { type: 'pulse', gain: 0.09 }))
    }
  },
  /** dot-matrix printer while the receipt comes out */
  printer(sec: number) {
    const t = now()
    if (t < 0) return
    for (let x = 0; x < sec; x += 0.042) {
      if (Math.random() < 0.15) continue
      noise(t + x, 0.03, { filter: 'bandpass', f: 1800 + Math.random() * 900, q: 2, gain: 0.16 })
    }
    tone(t, 95, sec, { type: 'sawtooth', gain: 0.025, attack: 0.05, lp: 300 })
  },
  /** cash register when the receipt is saved */
  kaching() {
    const t = now()
    if (t < 0) return
    noise(t, 0.08, { filter: 'bandpass', f: 3000, gain: 0.2 })
    tone(t + 0.08, 2093, 0.9, { gain: 0.12 })
    tone(t + 0.08, 2637, 0.9, { gain: 0.1 })
    tone(t + 0.16, 3136, 0.7, { gain: 0.07 })
  },
}
