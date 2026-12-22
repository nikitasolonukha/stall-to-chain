import { describe, expect, it } from 'vitest'
import { createGame } from '../engine/engine'
import { cleanName, dailySeed, decodeChallenge, encodeChallenge, nickname, resultOf, todayKey } from './share'

describe('ссылка-вызов: чужие данные проверяются', () => {
  it('туда и обратно', () => {
    const code = encodeChallenge({ seed: 2026, day: 42, value: 1_234_567, name: 'Никита', mods: { rent: true } })
    expect(decodeChallenge(code)).toEqual({ seed: 2026, day: 42, value: 1_234_567, name: 'Никита', mods: { rent: true, oneSupplier: undefined, noRobots: undefined }, date: undefined })
  })

  it('испорченная, пустая, огромная, подделанная — null, игра откроется обычной', () => {
    const bad = [null, '', '%%%', 'abc', 'a'.repeat(500), btoa('{"v":1,"s":-5,"d":3,"w":1}'), btoa('{"v":1,"s":5,"d":3,"w":1e20}'), btoa('{"v":2,"s":5,"d":3,"w":1}'), btoa('[1,2]'), btoa('{"v":1,"s":5.5,"d":3,"w":1}')]
    for (const b of bad) expect(decodeChallenge(b as string | null)).toBeNull()
  })

  it('имя: без разметки и управляющих символов, не длиннее 16', () => {
    expect(cleanName('<img src=x onerror=alert(1)>')).toBe('Друг')
    expect(cleanName('<b>Вася</b>')).toBe('Вася')
    expect(cleanName('  ')).toBe('Друг')
    expect(cleanName(42)).toBe('Друг')
    expect(cleanName('Аня\u202e\u0000 из 5Б').length).toBeLessThanOrEqual(16)
    const code = encodeChallenge({ seed: 7, day: 9, value: 1, name: '<script>alert(1)</script>' })
    expect(decodeChallenge(code)!.name).not.toMatch(/[<>]/)
  })

  it('испытание дня: зерно по дате одинаковое у всех', () => {
    expect(dailySeed('2026-12-24')).toBe(dailySeed('2026-12-24'))
    expect(dailySeed('2026-12-24')).not.toBe(dailySeed('2026-12-25'))
    expect(todayKey(new Date(2026, 11, 3))).toBe('2026-12-03')
  })

  it('карточка: прозвище и результат считаются из игры', () => {
    const g = createGame(3)
    expect(nickname(g)).toBe('Хозяин ларька')
    expect(resultOf(g).day).toBe(1)
  })
})
