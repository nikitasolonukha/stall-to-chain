// Короткие звуки действий: монета в кассу, грузовик, выбор, праздник открытия, грустный уход.
// Синтез в браузере (Web Audio), без файлов. Включаются и выключаются той же кнопкой «Звук», что и музыка.

export type Sfx = 'coin' | 'truck' | 'pick' | 'fanfare' | 'sad' | 'level' | 'star'

let ctx: AudioContext | null = null
let enabled = true
let last: Partial<Record<Sfx, number>> = {}

export function setSfx(on: boolean) {
  enabled = on
}

function note(c: AudioContext, freq: number, at: number, dur: number, type: OscillatorType, vol: number, slide = 0) {
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, at + dur)
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(vol, at + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  o.connect(g).connect(c.destination)
  o.start(at)
  o.stop(at + dur + 0.02)
}

export function play(kind: Sfx) {
  if (!enabled || typeof AudioContext === 'undefined') return
  // на ×4 продажи идут часто: один и тот же звук не чаще раза в 120 мс
  const now = performance.now()
  if (now - (last[kind] ?? 0) < 120) return
  last[kind] = now
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const c = ctx
    const t = c.currentTime + 0.01
    switch (kind) {
      case 'coin':
        note(c, 1318, t, 0.08, 'square', 0.05)
        note(c, 1975, t + 0.06, 0.16, 'square', 0.05)
        break
      case 'truck':
        note(c, 220, t, 0.12, 'triangle', 0.08)
        note(c, 330, t + 0.1, 0.14, 'triangle', 0.08)
        break
      case 'pick':
        note(c, 660, t, 0.07, 'sine', 0.08, 1.4)
        break
      case 'star':
        note(c, 880, t, 0.1, 'sine', 0.07)
        note(c, 1320, t + 0.08, 0.18, 'sine', 0.07)
        break
      case 'sad':
        note(c, 330, t, 0.22, 'triangle', 0.05, 0.7)
        break
      case 'level':
        ;[523, 659, 784, 1046].forEach((f, i) => note(c, f, t + i * 0.08, 0.2, 'triangle', 0.07))
        break
      case 'fanfare':
        ;[392, 523, 659, 784, 659, 1046].forEach((f, i) => note(c, f, t + i * 0.11, i === 5 ? 0.5 : 0.18, 'square', 0.045))
        break
    }
  } catch {
    // нет звука — игра идёт без него
  }
}

/** Меньше движения: системная настройка */
export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
