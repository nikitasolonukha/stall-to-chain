// Спокойная фоновая музыка. Мелодию никто не записывал: её играет сам браузер
// через Web Audio. Аккорды идут по кругу Fmaj7 → Em7 → Dm7 → Cmaj7, а мелодия
// каждый раз собирается заново из пентатоники, поэтому за долгую игру не надоедает.

const BPM = 66
const VOLUME = 0.42
const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12)

const CHORDS = [
  { bass: 41, notes: [57, 60, 64, 65] }, // Fmaj7
  { bass: 40, notes: [55, 59, 62, 64] }, // Em7
  { bass: 38, notes: [57, 60, 62, 65] }, // Dm7
  { bass: 36, notes: [55, 59, 60, 64] }, // Cmaj7
]
const SCALE = [72, 74, 76, 79, 81, 84] // до мажорная пентатоника
const STEPS_PER_CHORD = 16 // восьмые, два такта на аккорд

class Music {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private bus!: GainNode
  private melodyBus!: GainNode
  private timer = 0
  private step = 0
  private next = 0
  private motif: (number | null)[] = []
  private on = false

  private ensure(): AudioContext {
    if (this.ctx) return this.ctx
    const c = new AudioContext()
    this.ctx = c
    this.master = c.createGain()
    this.master.gain.value = 0
    const comp = c.createDynamicsCompressor()
    this.master.connect(comp).connect(c.destination)

    const tone = c.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 3200
    tone.connect(this.master)
    this.bus = c.createGain()
    this.bus.connect(tone)

    // мягкое эхо зала
    const verb = c.createConvolver()
    const len = c.sampleRate * 2.8
    const ir = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3
    }
    verb.buffer = ir
    const wet = c.createGain()
    wet.gain.value = 0.38
    this.bus.connect(verb).connect(wet).connect(this.master)

    // у мелодии ещё и повтор на точку с восьмой
    this.melodyBus = c.createGain()
    this.melodyBus.connect(this.bus)
    const delay = c.createDelay(2)
    delay.delayTime.value = (60 / BPM) * 0.75
    const fb = c.createGain()
    fb.gain.value = 0.32
    const dWet = c.createGain()
    dWet.gain.value = 0.28
    this.melodyBus.connect(delay)
    delay.connect(fb).connect(delay)
    delay.connect(dWet).connect(this.bus)

    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return
      if (document.hidden) this.ctx.suspend()
      else if (this.on) this.ctx.resume()
    })
    return c
  }

  /** Включить. Браузер даст звук только после касания или клика по странице. */
  start() {
    const c = this.ensure()
    if (!document.hidden) c.resume()
    if (this.on) return
    this.on = true
    const t = c.currentTime
    this.master.gain.cancelScheduledValues(t)
    this.master.gain.setValueAtTime(this.master.gain.value, t)
    this.master.gain.linearRampToValueAtTime(VOLUME, t + 2.5)
    this.step = 0
    this.next = t + 0.1
    window.clearInterval(this.timer)
    this.timer = window.setInterval(() => this.tick(), 100)
  }

  stop() {
    if (!this.on || !this.ctx) {
      this.on = false
      return
    }
    this.on = false
    window.clearInterval(this.timer)
    const c = this.ctx
    const t = c.currentTime
    this.master.gain.cancelScheduledValues(t)
    this.master.gain.setValueAtTime(this.master.gain.value, t)
    this.master.gain.linearRampToValueAtTime(0, t + 0.6)
    window.setTimeout(() => {
      if (!this.on) c.suspend()
    }, 800)
  }

  private tick() {
    const c = this.ctx
    if (!c || c.state !== 'running') return
    const eighth = 60 / BPM / 2
    // после сна вкладки не играем пропущенное разом
    if (this.next < c.currentTime - 0.2) this.next = c.currentTime + 0.05
    while (this.next < c.currentTime + 0.5) {
      this.play(this.step, this.next, eighth)
      this.step++
      this.next += eighth
    }
  }

  private play(step: number, t: number, eighth: number) {
    const inChord = step % STEPS_PER_CHORD
    const chordNo = Math.floor(step / STEPS_PER_CHORD)
    const chord = CHORDS[chordNo % CHORDS.length]
    if (inChord === 0) {
      this.pad(chord.notes, t, STEPS_PER_CHORD * eighth)
      // новая фраза каждые два аккорда, вторая половина круга её повторяет с вариацией
      if (chordNo % 2 === 0) this.motif = this.makeMotif(chordNo % 4 === 2)
    }
    if (inChord === 0 || inChord === 8) this.bass(chord.bass, t, eighth * 7)
    // каждый четвёртый круг мелодия молчит, остаются только аккорды
    if (Math.floor(chordNo / 4) % 4 === 3) return
    const note = this.motif[(chordNo % 2) * STEPS_PER_CHORD + inChord]
    if (note != null) this.pluck(note, t + (inChord % 2 ? eighth * 0.08 : 0))
  }

  private makeMotif(answer: boolean): (number | null)[] {
    const out: (number | null)[] = []
    let idx = 2
    for (let i = 0; i < STEPS_PER_CHORD * 2; i++) {
      const strong = i % 4 === 0
      const p = (strong ? 0.5 : 0.18) * (i >= STEPS_PER_CHORD + 10 ? 0.3 : 1)
      if (Math.random() < p) {
        idx = Math.max(0, Math.min(SCALE.length - 1, idx + Math.round((Math.random() - 0.5) * 3)))
        out.push(SCALE[idx] - (answer && i > 4 ? 12 : 0))
      } else out.push(null)
    }
    return out
  }

  private pad(notes: number[], t: number, dur: number) {
    const c = this.ctx!
    const f = c.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = 1100
    f.connect(this.bus)
    for (const n of notes) {
      for (const detune of [-7, 7]) {
        const o = c.createOscillator()
        o.type = 'triangle'
        o.frequency.value = mtof(n)
        o.detune.value = detune
        const g = c.createGain()
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(0.03, t + 1.8)
        g.gain.setValueAtTime(0.03, t + dur - 0.2)
        g.gain.linearRampToValueAtTime(0, t + dur + 2.2)
        o.connect(g).connect(f)
        o.start(t)
        o.stop(t + dur + 2.4)
      }
    }
  }

  private bass(n: number, t: number, dur: number) {
    const c = this.ctx!
    const o = c.createOscillator()
    o.type = 'sine'
    o.frequency.value = mtof(n)
    const g = c.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.16, t + 0.06)
    g.gain.exponentialRampToValueAtTime(0.001, t + dur)
    o.connect(g).connect(this.bus)
    o.start(t)
    o.stop(t + dur + 0.1)
  }

  private pluck(n: number, t: number) {
    const c = this.ctx!
    const g = c.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.075, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0008, t + 1.6)
    g.connect(this.melodyBus)
    const o = c.createOscillator()
    o.type = 'triangle'
    o.frequency.value = mtof(n)
    o.connect(g)
    // тихий обертон, как у музыкальной шкатулки
    const o2 = c.createOscillator()
    o2.type = 'sine'
    o2.frequency.value = mtof(n + 12)
    const g2 = c.createGain()
    g2.gain.value = 0.25
    o2.connect(g2).connect(g)
    o.start(t)
    o2.start(t)
    o.stop(t + 1.7)
    o2.stop(t + 1.7)
  }
}

// Один проигрыватель на страницу. При горячей перезагрузке модуля новый экземпляр
// не создаётся, иначе старый продолжал бы играть и кнопка его бы не выключила.
const g = globalThis as unknown as { __stallMusic?: Music }
export const music: Music = (g.__stallMusic ??= new Music())
