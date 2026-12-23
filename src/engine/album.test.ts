import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { albumCount, albumOf, albumTotal, canNewGamePlus, legacyOf } from './album'
import { createGame } from './engine'
import { migrateSave } from './migrate'
import { ownedLooks, xpOf } from './progress'
import { hintTomorrow } from './tree'
import type { GameState } from './types'

const load = (name: string): GameState => {
  const g = JSON.parse(gunzipSync(readFileSync(new URL(`../fixtures/${name}`, import.meta.url))).toString('utf8'))
  migrateSave(g, 'test')
  return g
}

describe('альбом и новая игра+', () => {
  it('альбом собирается из игры: товары, события, украшения', () => {
    const g = load('save-v2-final.json.gz')
    const a = albumOf(g)
    expect(a.goods.length).toBeGreaterThan(5)
    expect(a.events.length).toBeGreaterThan(3)
    expect(a.decor.length).toBeGreaterThan(3)
    expect(albumCount(g)).toBeLessThanOrEqual(albumTotal())
    expect(createGame(1) && albumCount(createGame(1))).toBe(0)
  })

  it('после финала: альбом, достижения и стиль переходят, опыт и деньги — нет', () => {
    const g = load('save-v2-final.json.gz')
    expect(canNewGamePlus(g)).toBe(true)
    const leg = legacyOf(g)
    const fresh = createGame(77)
    const plus = createGame(77)
    plus.mods = { plus: true }
    plus.legacy = leg
    expect(plus.cash).toBe(fresh.cash)
    expect(xpOf(plus)).toBe(xpOf(fresh))
    expect(albumCount(plus)).toBe(albumCount(g))
    expect(ownedLooks(plus).colors.length).toBe(ownedLooks(g).colors.length)
    expect(Object.keys(leg.achievements).length).toBe(Object.keys(g.campaign.achievements).length)
    expect(leg.runs).toBe(1)
    // особенность новой игры+: подсказка на завтра с первого дня
    expect(hintTomorrow(fresh, 's1')).toEqual([])
    expect(hintTomorrow(plus, 's1')).toHaveLength(3)
    // вторая новая игра+ копит
    expect(legacyOf({ ...g, legacy: leg }).runs).toBe(2)
  })

  it('до финала новой игры+ нет', () => {
    expect(canNewGamePlus(load('save-v2-ch3.json.gz'))).toBe(false)
  })
})
