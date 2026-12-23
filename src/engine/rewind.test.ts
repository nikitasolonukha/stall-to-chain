// Перемотка сама игру не проходит: без решений игрока (закупка, рост, ответы) финала нет
import { expect, it } from 'vitest'
import { addRule, createGame, simulateDays } from './engine'
import { resolveEvent } from './campaign'

it('одна перемотка с роботом и отказами в событиях не доходит до финала за 400 дней', () => {
  for (const seed of [11, 12, 13]) {
    const g = createGame(seed)
    addRule(g, { name: 'Сеть', enabled: true, storeId: '*', productId: '*', trigger: { kind: 'cover_below', days: 1.5 }, action: { kind: 'cover', days: 2.5 } })
    for (let i = 0; i < 400; i++) {
      for (const ev of [...g.campaign.events]) resolveEvent(g, ev.uid, ev.fallback)
      simulateDays(g, 1, { stops: true })
    }
    expect(g.campaign.chapter, `зерно ${seed}`).toBeLessThanOrEqual(2)
  }
})
