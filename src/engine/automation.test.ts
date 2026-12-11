import { describe, expect, it } from 'vitest'
import { addRule, capacity, createGame, inTransit, placeOrder, runAutomation } from './engine'
import type { GameState, RuleAction, RuleTrigger } from './types'

// В магазине можно до 10 правил: два правила на один товар
function shopGame(): GameState {
  const g = createGame(11)
  g.stage = 'shop'
  g.cash = 50_000
  return g
}
const always: RuleTrigger = { kind: 'stock_below', units: 500 }
const add = (g: GameState, name: string, action: RuleAction) => {
  const r = addRule(g, { name, enabled: true, storeId: 's1', productId: 'water', trigger: always, action })
  expect(r.ok, r.ok ? '' : r.error).toBe(true)
}
const todayLog = (g: GameState) => g.autoLog.filter((e) => e.day === g.day && e.productId === 'water')

describe('порядок правил автозаказа', () => {
  it('верхнее правило ничего не заказало — нижнее заказывает', () => {
    const g = shopGame()
    // 10 шт. воды уже в пути: верхнему правилу «до 5 шт.» заказывать нечего
    expect(placeOrder(g, 's1', [{ productId: 'water', qty: 10 }], { source: 'player', arriveDay: g.day + 1 }).ok).toBe(true)
    add(g, 'До 5 шт.', { kind: 'up_to', level: 5 })
    add(g, 'Ещё 40 шт.', { kind: 'fixed', qty: 40 })
    runAutomation(g)
    const [first, second] = todayLog(g)
    expect(first.result).toBe('skipped')
    expect(first.reason).toMatch(/целевой запас уже набран/)
    expect(second.result).toBe('ordered')
    expect(second.qty).toBe(40)
    expect(inTransit(g, 's1', 'water')).toBe(50)
  })

  it('верхнее правило заказало — нижнее не делает дубль', () => {
    const g = shopGame()
    add(g, 'Первое: 40 шт.', { kind: 'fixed', qty: 40 })
    add(g, 'Второе: 30 шт.', { kind: 'fixed', qty: 30 })
    runAutomation(g)
    const [first, second] = todayLog(g)
    expect(first.result).toBe('ordered')
    expect(second.result).toBe('skipped')
    expect(second.reason).toMatch(/Заказ уже создан другим правилом: «Первое: 40 шт\.»/)
    expect(inTransit(g, 's1', 'water')).toBe(40)
    expect(g.deliveries.filter((d) => d.source === 'auto')).toHaveLength(1)
  })

  it('причины пропуска различаются: нет места и не хватает денег', () => {
    const g = shopGame()
    add(g, 'Заполнить склад', { kind: 'up_to', level: 500 })
    // склад забит до предела, а цель правила выше вместимости
    g.stores[0].stock.water = capacity(g.stores[0])
    expect(capacity(g.stores[0])).toBeLessThan(500)
    runAutomation(g)
    expect(todayLog(g)[0].reason).toMatch(/нет места на складе/)

    const poor = shopGame()
    poor.cash = 1000
    add(poor, 'Много воды', { kind: 'fixed', qty: 200 })
    runAutomation(poor)
    expect(todayLog(poor)[0].result).toBe('skipped')
    expect(todayLog(poor)[0].reason).toMatch(/не хватает денег/)
  })
})
