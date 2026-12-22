import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { effectMult } from './campaign'
import { deliveryFeeFor, storeCost } from './city'
import { createGame, endDay, fixedCosts, rentOf, storeSites, unitCost, weekdayIndex } from './engine'
import { migrateSave } from './migrate'
import { treePoints } from './progress'
import { reconcile } from './reports'
import { buyUpgrade, haggle, hintTomorrow, nightSalary, pointsLeft, respec, RESPEC_COST, startPromo, toggleNight, treeMult, UPGRADES } from './tree'
import type { GameState } from './types'

const load = (name: string): GameState => {
  const g = JSON.parse(gunzipSync(readFileSync(new URL(`../fixtures/${name}`, import.meta.url))).toString('utf8'))
  migrateSave(g, 'test')
  return g
}
const ok = (g: GameState) => {
  for (const row of reconcile(g)) expect(row.ok, row.label).toBe(true)
}
/** сохранение с высоким уровнем, дерево пустое; очки ставим явно */
const rich = (tree: string[] = []) => {
  const g = load('save-v2-final.json.gz')
  g.campaign.tree = tree
  return g
}

describe('дерево улучшений', () => {
  it('3 ветки по 7, «+N%» не больше трети, на всё очков не хватит', () => {
    expect(UPGRADES).toHaveLength(21)
    for (const b of ['trade', 'team', 'city']) expect(UPGRADES.filter((u) => u.branch === b)).toHaveLength(7)
    expect(UPGRADES.filter((u) => u.plain).length).toBeLessThanOrEqual(7)
    expect(UPGRADES.reduce((s, u) => s + u.cost, 0)).toBeGreaterThan(treePoints(30))
  })

  it('закрыто до 8-го уровня; без улучшений все множители ровно 1', () => {
    const g = createGame(5)
    expect(buyUpgrade(g, 't_hint').ok).toBe(false)
    expect(treeMult(g, 's1', 'water', 3, 5)).toBe(1)
    expect(hintTomorrow(g, 's1')).toEqual([])
  })

  it('очки кончаются, зависимость соблюдается, сброс — за деньги через журнал', () => {
    const g = rich()
    expect(buyUpgrade(g, 'c_shift').ok).toBe(false) // нужна ночная смена
    let bought = 0
    for (const u of UPGRADES) if (buyUpgrade(g, u.id).ok) bought++
    expect(bought).toBeLessThan(UPGRADES.length)
    expect(pointsLeft(g)).toBeLessThan(2)
    const cash = g.cash
    expect(respec(g).ok).toBe(true)
    expect(g.cash).toBe(cash - RESPEC_COST)
    expect(g.campaign.tree).toEqual([])
    ok(g)
  })

  it('торг: заказы дня дешевле на 8%, снова — через неделю', () => {
    const g = rich(['t_haggle'])
    const before = unitCost(g, 'water')
    expect(haggle(g).ok).toBe(true)
    expect(unitCost(g, 'water')).toBeLessThan(before)
    expect(haggle(g).ok).toBe(false)
    endDay(g)
    expect(unitCost(g, 'water')).toBe(before)
  })

  it('ночная смена: поток +15% и зарплата ночного продавца через журнал', () => {
    const g = rich(['t_night'])
    const id = g.stores[0].id
    const fixed = fixedCosts(g)
    expect(toggleNight(g, id).ok).toBe(true)
    expect(nightSalary(g, id)).toBe(900)
    expect(fixedCosts(g)).toBe(fixed + 900)
    expect(treeMult(g, id, 'water', g.day, 1)).toBeCloseTo(1.15)
    g.campaign.tree!.push('c_shift')
    expect(nightSalary(g, id)).toBe(450)
    endDay(g)
    expect(g.ops.some((o) => o.note?.startsWith('Ночной продавец'))).toBe(true)
    ok(g)
  })

  it('акция дня: расход 300 ₽ и завтра товар ×1,5', () => {
    const g = rich(['t_promo'])
    const id = g.stores[0].id
    const cash = g.cash
    expect(startPromo(g, id, 'water').ok).toBe(true)
    expect(g.cash).toBe(cash - 300)
    expect(treeMult(g, id, 'water', g.day + 1, weekdayIndex(g.day + 1))).toBeCloseTo(1.5)
    expect(startPromo(g, id, 'bread').ok).toBe(false)
    ok(g)
  })

  it('город и команда: аренда, цена точки, доставка, участки, звёзды', () => {
    const g = rich()
    const st = g.stores[0]
    const rent = rentOf(st, g)
    const cost = storeCost(g)
    const fee = deliveryFeeFor(g, st, 1000)
    const sites = storeSites(g).length
    g.campaign.tree = ['g_rent', 'g_realtor', 'c_courier', 'g_sites']
    expect(rentOf(st, g)).toBe(Math.round(rent * 0.9))
    expect(storeCost(g)).toBe(Math.round(cost * 0.85))
    if (!g.campaign.dc) expect(deliveryFeeFor(g, st, 1000)).toBe(Math.round(fee / 2))
    expect(storeSites(g).length).toBe(sites + 1)
  })

  it('подсказка на завтра: три товара, по ожиданию спроса', () => {
    const g = rich(['t_hint'])
    const h = hintTomorrow(g, g.stores[0].id)
    expect(h).toHaveLength(3)
    expect(h[0].qty).toBeGreaterThanOrEqual(h[2].qty)
    expect(effectMult(g, g.stores[0].id, h[0].productId, g.day + 1)).toBeGreaterThan(0)
  })
})
