/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { resolveEvent } from './campaign'
import { acceptDelivery, addRule, createGame, endDay, placeOrder, upgradeToShop } from './engine'
import { isSave, migrateSave, SAVE_SCHEMA } from './migrate'
import { reconcile } from './reports'
import type { GameState } from './types'

// Сохранение снято игрой версии 1 (тег v1): зерно 2026, день 45, сеть из 4 точек, кредит и вывод денег.
const v1 = () => JSON.parse(gunzipSync(readFileSync(new URL('../fixtures/save-v1-day45.json.gz', import.meta.url))).toString('utf8'))

const allOk = (g: GameState) => {
  for (const row of reconcile(g)) expect(row.ok, `${row.label}: ждали ${row.expected}, получили ${row.actual}`).toBe(true)
}

describe('миграция сохранений', () => {
  it('сохранение версии 1 открывается: глава по этапу, сверка сходится, игра идёт дальше', () => {
    const raw = v1()
    expect(raw.schema).toBe(1)
    expect(raw.campaign).toBeUndefined()
    expect(isSave(raw)).toBe(true)
    const cash = raw.cash
    migrateSave(raw, 'test')
    const g = raw as GameState
    expect(g.schema).toBe(SAVE_SCHEMA)
    expect(g.cash).toBe(cash)
    expect(g.stores).toHaveLength(4)
    expect(g.campaign.chapter).toBe(4)
    expect(g.campaign.stars).toBe(0)
    allOk(g)
    for (let i = 0; i < 20; i++) {
      for (const ev of [...g.campaign.events]) resolveEvent(g, ev.uid, ev.choices[0].id)
      endDay(g)
    }
    expect(g.day).toBe(65)
    allOk(g)
  })

  it('сохранение текущей версии переживает запись и чтение без изменений', () => {
    const g = createGame(31)
    const d = placeOrder(g, 's1', [{ productId: 'water', qty: 30 }, { productId: 'bread', qty: 20 }], { source: 'player' })
    acceptDelivery(g, d.deliveryId!, 'player')
    addRule(g, { name: 'Под прогноз', enabled: true, storeId: 's1', productId: '*', trigger: { kind: 'cover_below', days: 1.5 }, action: { kind: 'cover', days: 2.5 } })
    // доходим до момента, когда висит событие и действуют эффекты
    for (let i = 0; i < 40 && !g.campaign.events.length; i++) endDay(g)
    expect(g.campaign.events.length).toBe(1)
    const saved = JSON.parse(JSON.stringify(g))
    expect(isSave(saved)).toBe(true)
    expect(migrateSave(saved, 'другая метка')).toBe(0)
    expect(saved).toEqual(JSON.parse(JSON.stringify(g)))
    // дальше обе копии играются одинаково
    for (const x of [g, saved as GameState]) {
      for (let i = 0; i < 15; i++) {
        for (const ev of [...x.campaign.events]) resolveEvent(x, ev.uid, ev.choices[0].id)
        endDay(x)
        if (x.stage === 'stall') upgradeToShop(x)
      }
    }
    expect(JSON.stringify(saved)).toBe(JSON.stringify(g))
    allOk(g)
  })

  it('мусор не считается сохранением', () => {
    expect(isSave(null)).toBe(false)
    expect(isSave({ schema: 3, stores: [], ops: [] })).toBe(false)
    expect(isSave({ schema: 1 })).toBe(false)
  })
})
