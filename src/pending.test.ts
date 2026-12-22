import { describe, expect, it } from 'vitest'
import { acceptDelivery, addRule, createGame, endDay, placeOrder } from './engine/engine'
import { reconcile } from './engine/reports'
import { lastOpId, packPending, unpackPending } from './pending'

const ROBOT = { enabled: true, productId: '*', trigger: { kind: 'cover_below' as const, days: 1.5 }, action: { kind: 'cover' as const, days: 2.5 } }

function game(days: number) {
  const g = createGame(7)
  g.archiveId = 'a1'
  const d = placeOrder(g, 's1', ['water', 'bread', 'milk'].map((productId) => ({ productId, qty: 25 })), { source: 'player' })
  acceptDelivery(g, d.deliveryId!, 'player')
  addRule(g, { name: 'Под прогноз', storeId: 's1', ...ROBOT })
  for (let i = 0; i < days; i++) endDay(g)
  return g
}

describe('запасная копия при закрытии вкладки', () => {
  it('без журнала и только с новыми операциями; собирается обратно в ту же игру', () => {
    const g = game(40) // журнал уже сворачивается: 30 дней в памяти
    const saved = structuredClone(g)
    for (let i = 0; i < 3; i++) endDay(g)
    const raw = packPending(g, lastOpId(saved), 1)
    expect(raw.length).toBeLessThan(JSON.stringify(g).length)
    const back = unpackPending(raw, saved)!
    expect(back.ops.map((o) => o.id)).toEqual(g.ops.map((o) => o.id))
    expect(back.cash).toBe(g.cash)
    expect(back.day).toBe(g.day)
    for (const row of reconcile(back)) expect(row.ok, row.label).toBe(true)
  })

  it('к чужой или более старой игре копия не приклеивается, мусор не ломает загрузку', () => {
    const g = game(5)
    const saved = structuredClone(g)
    endDay(g)
    const raw = packPending(g, lastOpId(saved), 1)
    expect(unpackPending(raw, { ...saved, archiveId: 'other' })).toBeNull()
    expect(unpackPending(raw, { ...saved, ops: saved.ops.slice(0, -1) })).toBeNull()
    expect(unpackPending(raw, undefined)).toBeNull()
    expect(unpackPending('{}', saved)).toBeNull()
    expect(unpackPending('{"baseLastId":1,"game":{}}', saved)).toBeNull()
  })

  it('копия старого вида (целое состояние) читается как раньше', () => {
    const g = game(2)
    const back = unpackPending(JSON.stringify({ t: 1, game: g }), undefined)!
    expect(back.day).toBe(g.day)
  })
})
