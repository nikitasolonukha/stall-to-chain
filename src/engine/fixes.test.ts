// Исправления по ревью кода части 3: каждый тест падал до исправления
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { createGame } from './engine'
import { growStore, renameStore } from './growth'
import { migrateSave } from './migrate'
import { playScene } from './story'
import { ownedLooks } from './progress'
import { albumOf } from './album'
import { campaignMorning } from './campaign'
import type { GameState } from './types'

const load = (name: string): GameState => {
  const g = JSON.parse(gunzipSync(readFileSync(new URL(`../fixtures/${name}`, import.meta.url))).toString('utf8'))
  migrateSave(g, 'test')
  return g
}

describe('исправления по ревью', () => {
  it('двойной клик по росту точки покупает один уровень', () => {
    const g = load('save-v2-final.json.gz')
    const id = g.stores[0].id
    const cash = g.cash
    expect(growStore(g, id, 1).ok).toBe(true)
    expect(growStore(g, id, 1).ok).toBe(false)
    expect(g.stores[0].growth).toBe(1)
    expect(cash - g.cash).toBe(15_000)
  })

  it('«Магазин Ромашка» не превращается в «Магазин «Магазин Ромашка»»', () => {
    const g = load('save-v2-final.json.gz')
    renameStore(g, g.stores[0].id, 'Магазин Ромашка')
    expect(g.stores[0].name).toBe('Магазин Ромашка')
    renameStore(g, g.stores[1].id, 'Ромашка')
    expect(g.stores[1].name).toBe('Магазин «Ромашка»')
  })

  it('частично испорченный сюжет и наследие не роняют игру', () => {
    const g = createGame(5) as GameState & { schema: number }
    ;(g.campaign as unknown as { story: unknown }).story = { seen: {} }
    ;(g as unknown as { legacy: unknown }).legacy = { runs: 'x', album: { people: 'oops' } }
    ;(g.campaign.looks as unknown as { colors: unknown }).colors = null
    migrateSave(g, 'test')
    expect(() => playScene(g, 's1_start', 'a')).not.toThrow()
    expect(g.campaign.story!.order).toContain('s1_start')
    expect(() => ownedLooks(g)).not.toThrow()
    expect(() => albumOf(g)).not.toThrow()
    expect(g.legacy!.runs).toBe(1)
  })

  it('цена доставки в оптовой партии совпадает с той, что спишется: с РЦ — без доставки', () => {
    const g = load('save-v2-final.json.gz')
    g.campaign.dc = { day: 1 }
    let seen = 0
    for (let i = 0; i < 400 && seen < 3; i++) {
      g.day++
      g.campaign.events = []
      g.campaign.nextEventDay = g.day
      campaignMorning(g)
      const ev = g.campaign.events.find((e) => e.kind === 'wholesale')
      if (!ev) continue
      seen++
      expect(ev.cost! % ev.qty!, ev.text).toBe(0)
    }
    expect(seen).toBeGreaterThan(0)
  })
})
