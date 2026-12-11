// Детерминированный генератор (mulberry32). Его состояние хранится в GameState,
// поэтому одна и та же последовательность действий даёт одинаковый результат —
// это нужно для воспроизводимых тестов и сверки.

export function nextRandom(state: { rng: number }): number {
  let t = (state.rng = (state.rng + 0x6d2b79f5) | 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function randInt(state: { rng: number }, min: number, max: number): number {
  return min + Math.floor(nextRandom(state) * (max - min + 1))
}

/** Пуассоновская случайная величина (Кнут для малых λ, нормальное приближение для больших) */
export function poisson(state: { rng: number }, lambda: number): number {
  if (lambda <= 0) return 0
  if (lambda > 40) {
    const u1 = Math.max(nextRandom(state), 1e-12)
    const u2 = nextRandom(state)
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
    return Math.max(0, Math.round(lambda + z * Math.sqrt(lambda)))
  }
  const L = Math.exp(-lambda)
  let k = 0
  let p = 1
  do {
    k++
    p *= nextRandom(state)
  } while (p > L)
  return k - 1
}
