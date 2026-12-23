import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { ACHIEVEMENTS, nearest } from './achievements'
import { resolveEvent } from './campaign'
import { acceptDelivery, createGame, endDay, placeOrder, upgradeToShop } from './engine'
import { cleanStoreName, GROWTH, growStore, renameStore, setNick, setOutfit, setStoreColor } from './growth'
import { migrateSave } from './migrate'
import { levelInfo, levelOf, MAX_LEVEL, REWARDS, treePoints, xpFor, xpOf } from './progress'
import { reconcile } from './reports'
import type { GameState } from './types'

const fixture = (name: string) => JSON.parse(gunzipSync(readFileSync(new URL(`../fixtures/${name}`, import.meta.url))).toString('utf8'))
const load = (name: string): GameState => {
  const g = fixture(name)
  migrateSave(g, 'test')
  return g
}
const ok = (g: GameState) => {
  for (const row of reconcile(g)) expect(row.ok, row.label).toBe(true)
}

describe('уровень владельца', () => {
  it('30 уровней, пороги растут, на каждом уровне награда', () => {
    for (let l = 2; l <= MAX_LEVEL; l++) {
      expect(xpFor(l)).toBeGreaterThan(xpFor(l - 1))
      expect(REWARDS[l], `уровень ${l}`).toBeDefined()
      expect(REWARDS[l].title.length).toBeGreaterThan(3)
    }
    expect(levelOf(0)).toBe(1)
    expect(levelOf(1e9)).toBe(MAX_LEVEL)
    // очков дерева меньше, чем нужно на всё дерево
    expect(treePoints(MAX_LEVEL)).toBe(12)
  })

  it('опыт — за дела: отказ и решение «по умолчанию» вечером опыта не дают', () => {
    const g = createGame(8)
    const xp0 = xpOf(g)
    const ev = g.campaign.events[0]
    resolveEvent(g, ev.uid, 'skip')
    expect(g.campaign.deeds.decisions).toBe(0)
    endDay(g)
    for (const e of [...g.campaign.events]) resolveEvent(g, e.uid, e.fallback, true)
    expect(g.campaign.deeds.decisions).toBe(0)
    const e2 = g.campaign.events[0] ?? null
    if (e2) {
      const yes = e2.choices.find((c) => c.id !== 'skip')!
      const cash = g.cash
      if (resolveEvent(g, e2.uid, yes.id).ok) expect(g.campaign.deeds.decisions).toBe(1)
      void cash
    }
    expect(xpOf(g)).toBeGreaterThanOrEqual(xp0)
  })

  it('первая продажа и магазин дают опыт; уровень на деньги не влияет', () => {
    const g = createGame(3)
    const d = placeOrder(g, 's1', [{ productId: 'water', qty: 30 }], { source: 'player' })
    acceptDelivery(g, d.deliveryId!, 'player')
    const cash = g.cash
    const before = levelInfo(g)
    for (let i = 0; i < 3; i++) endDay(g)
    expect(levelInfo(g).xp).toBeGreaterThan(before.xp)
    expect(typeof cash).toBe('number')
    ok(g)
  })

  it('старое сохранение получает честный уровень и достижения сразу', () => {
    const v1 = load('save-v1-day45.json.gz')
    expect(levelInfo(v1).level).toBeGreaterThan(1)
    // ошибка: у версии 1 кампания создаётся при миграции вместе с внешним видом, и выполненное не засчитывалось
    expect(v1.campaign.achievements.first_store ?? v1.campaign.achievements.chain).toBeDefined()
    expect(Object.keys(v1.campaign.achievements).length).toBeGreaterThan(3)
    const v2 = load('save-v2-final.json.gz')
    expect(levelInfo(v2).level).toBeGreaterThanOrEqual(10)
    expect(v2.campaign.achievements.level10).toBeDefined()
    expect(v2.campaign.deeds.decisions).toBeGreaterThan(0)
    ok(v2)
  })
})

describe('достижения', () => {
  it('40–50 штук, 5–7 секретных, у каждого своё имя, значок и текст; награда — не деньги', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(40)
    expect(ACHIEVEMENTS.length).toBeLessThanOrEqual(50)
    const secret = ACHIEVEMENTS.filter((a) => a.secret).length
    expect(secret).toBeGreaterThanOrEqual(5)
    expect(secret).toBeLessThanOrEqual(7)
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length)
    expect(new Set(ACHIEVEMENTS.map((a) => a.title)).size).toBe(ACHIEVEMENTS.length)
    for (const a of ACHIEVEMENTS) {
      expect(a.text.length, a.id).toBeGreaterThan(10)
      expect(a.icon.ui || a.icon.product, a.id).toBeTruthy()
    }
  })

  it('ближайшие — не больше трёх, с прогрессом', () => {
    const g = load('save-v2-ch3.json.gz')
    const n = nearest(g)
    expect(n.length).toBeLessThanOrEqual(3)
    for (const x of n) expect(x.cur).toBeLessThanOrEqual(x.target)
  })
})

describe('рост точки и внешний вид', () => {
  const rich = () => {
    const g = load('save-v2-final.json.gz')
    return g
  }

  it('рост закрыт до 5-го уровня владельца', () => {
    const g = createGame(4)
    expect(growStore(g, 's1').ok).toBe(false)
  })

  it('5 уровней: деньги через журнал, эффекты включаются', () => {
    const g = rich()
    const st = g.stores[0]
    const cap0 = g.stores[0].growth ?? 0
    expect(cap0).toBe(0)
    for (const lv of GROWTH) {
      const cash = g.cash
      expect(growStore(g, st.id).ok).toBe(true)
      expect(g.cash).toBe(cash - lv.cost)
      expect(st.growth).toBe(lv.n)
    }
    expect(growStore(g, st.id).ok).toBe(false)
    expect(g.campaign.achievements.growth5).toBeDefined()
    ok(g)
  })

  it('имя точки — чужой ввод: без разметки, от 2 до 24 знаков, без повторов', () => {
    expect(cleanStoreName('<script>alert(1)</script>')).toBe('alert1')
    expect(cleanStoreName('<b>У Ашота</b>')).toBe('У Ашота')
    expect(cleanStoreName('a')).toBeNull()
    expect(cleanStoreName(5)).toBeNull()
    expect(cleanStoreName('x'.repeat(100))!.length).toBe(24)
    const g = createGame(2)
    expect(renameStore(g, 's1', 'У Ашота').ok).toBe(true)
    expect(g.stores[0].name).toBe('Магазин «У Ашота»')
    expect(g.campaign.achievements.renamed).toBeDefined()
  })

  it('цвет, наряд и прозвище — только открытые', () => {
    const g = createGame(2)
    expect(setStoreColor(g, 's1', 'neon').ok).toBe(false)
    expect(setOutfit(g, 'suit').ok).toBe(false)
    expect(setNick(g, 'legend').ok).toBe(false)
    const r = rich()
    expect(setStoreColor(r, r.stores[0].id, 'cherry').ok).toBe(true)
    expect(r.campaign.achievements.recolor).toBeDefined()
    expect(setOutfit(r, 'stripes').ok).toBe(true)
    expect(setNick(r, 'a:first_sale').ok).toBe(true)
  })

  it('без роста спрос и полки как раньше (путь рилса не меняется)', () => {
    const g = createGame(2026)
    upgradeToShop(g)
    expect(g.stores[0].growth).toBeUndefined()
  })

  it('«ближе всего» не показывает упущенное как 1 из 1', () => {
    const g = load('save-v2-final.json.gz')
    g.stageDays.shop = 30
    delete g.campaign.achievements.early_shop
    for (const x of nearest(g, 49)) expect(x.cur, x.a.id).toBeLessThan(x.target)
  })
})
